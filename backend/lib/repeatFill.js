/**
 * 반복 일정 채우기 (2026-12-21, 끝나는 날 없는 반복)
 *
 * schedule_repeats 의 규칙마다 앞으로 8주치(REPEAT_HORIZON_DAYS) 일정이 늘 있도록 schedules 에 날짜를 더한다.
 *  - 끝나는 날이 있는 규칙은 끝나는 날까지 한 번에 만든다.
 *  - generated_until(여기까지 만들었다)보다 뒤의 날짜만 만든다. 그래서 운영진이 지운 날짜는 다시 생기지 않는다.
 *  - 이미 지난 날짜·시각은 만들지 않는다(서버가 며칠 꺼져 있었어도 과거 일정이 생기지 않게).
 *  - '반복 그만하기'(stopped_at)를 누른 규칙은 건너뛴다.
 *  - 같은 규칙·날짜는 UNIQUE 라서 두 번 돌려도(서버 여러 대여도) 겹치지 않는다.
 *
 * 언제 도나:
 *  - 반복 일정을 만들 때 바로 (routes/schedules.js)
 *  - 서버를 켤 때 한 번, 그 뒤 6시간마다 (startRepeatScheduler, server.js)
 *  - 일정을 볼 때 그 자리에서 (fillClubRepeats·fillDueRepeatsThrottled, 2026-12-21 브랜든: "그것도 넣어 줘")
 *    서버가 잠드는 호스팅이라 6시간 타이머가 한동안 못 돌아도, 사용자가 일정을 열면 모자란 날짜가 먼저 채워진다.
 *    채울 게 없으면 색인을 탄 SELECT 한 번으로 끝난다. 실패해도 일정 목록은 그대로 보여 준다(로그만 남김).
 *  - 원하면 `npm run repeats:fill` 을 cron 으로 돌릴 수도 있다(fill_repeats.js, 꼭 필요하지는 않다)
 *
 * 날짜·시각은 이 Node 프로세스 현지 시각(KST) 기준이다 (lib/schedules.js 의 nowLocal 과 같은 기준).
 *
 * 사용 예)
 *   const filler = createRepeatFiller({ dbGet, dbAll, dbTransaction });
 *   await filler.fillRepeat(repeatId);   // → 새로 만든 일정 id 목록
 *   await filler.fillAllRepeats();       // → 새로 만든 일정 수
 */
const { repeatDatesBetween, addDays, REPEAT_HORIZON_DAYS } = require('./repeat');
const { nowLocal } = require('./schedules');

const REPEAT_COLUMNS = `id, club_id, created_by, venue_id, title, description, capacity, fee, weekdays, interval_weeks,
  start_date, until_date, start_time, end_time, end_day_offset, generated_until, stopped_at`;

/** 서버에서 반복을 채우는 간격 (6시간). 하루 한 번이면 되지만 서버가 잠깐 꺼졌다 켜져도 빨리 따라잡게 짧게 둔다 */
const FILL_INTERVAL_MS = 6 * 60 * 60 * 1000;

const maxDate = (...dates) => dates.filter(Boolean).sort().pop();

function createRepeatFiller({ dbGet, dbAll, dbTransaction }) {
  /** 규칙 하나 채우기. repeat: 행 또는 id. 반환: 새로 만든 일정 id 목록 */
  async function fillRepeat(repeat, { now = nowLocal() } = {}) {
    const row =
      typeof repeat === 'object' ? repeat : await dbGet(`SELECT ${REPEAT_COLUMNS} FROM schedule_repeats WHERE id = ?`, [repeat]);
    if (!row || row.stopped_at) return [];

    const today = now.slice(0, 10);
    // 끝나는 날이 없으면 오늘(첫 날짜가 뒤면 첫 날짜)부터 8주치, 있으면 끝나는 날까지
    const horizon = row.until_date || addDays(maxDate(today, row.start_date), REPEAT_HORIZON_DAYS - 1);
    const from = maxDate(row.start_date, today, row.generated_until ? addDays(row.generated_until, 1) : null);
    if (from > horizon) return [];

    const rule = {
      weekdays: row.weekdays.map(Number),
      intervalWeeks: row.interval_weeks,
      startDate: row.start_date,
      until: row.until_date,
    };
    const dates = repeatDatesBetween(rule, from, horizon).filter((date) => `${date} ${row.start_time}` > now);

    const steps = dates.map((date) => ({
      sql: `INSERT INTO schedules (club_id, venue_id, created_by, title, description, start_at, end_at, capacity, fee,
                                   rsvp_deadline, guest_slots, repeat_id, repeat_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)
            ON CONFLICT (repeat_id, repeat_date) WHERE repeat_id IS NOT NULL DO NOTHING`,
      params: [
        row.club_id,
        row.venue_id,
        row.created_by,
        row.title,
        row.description,
        `${date} ${row.start_time}`,
        row.end_time ? `${addDays(date, row.end_day_offset)} ${row.end_time}` : null,
        row.capacity,
        row.fee,
        row.id,
        date,
      ],
    }));
    steps.push({
      sql: `UPDATE schedule_repeats SET generated_until = GREATEST(COALESCE(generated_until, ?::date), ?::date) WHERE id = ?`,
      params: [horizon, horizon, row.id],
    });
    const results = await dbTransaction(steps);
    return results
      .slice(0, dates.length)
      .map((r) => r.lastID)
      .filter((id) => id != null);
  }

  /**
   * 채울 게 남은 규칙만 골라 채우기. clubId 를 주면 그 동호회만. 반환: 새로 만든 일정 수
   * '채울 게 남았다' = 멈추지 않았고, 만든 곳(generated_until)이 끝나는 날 또는 오늘+8주에 못 미친다.
   * (첫 날짜가 먼 미래인 규칙은 그 날짜 기준으로 이미 더 멀리 만들어 둬서 걸리지 않는다)
   */
  async function fillDueRepeats({ clubId = null, now = nowLocal() } = {}) {
    const horizon = addDays(now.slice(0, 10), REPEAT_HORIZON_DAYS - 1);
    const rows = await dbAll(
      `SELECT ${REPEAT_COLUMNS} FROM schedule_repeats
       WHERE stopped_at IS NULL
         ${clubId != null ? 'AND club_id = ?' : ''}
         AND (generated_until IS NULL OR generated_until < LEAST(COALESCE(until_date, ?::date), ?::date))
       ORDER BY id`,
      clubId != null ? [clubId, horizon, horizon] : [horizon, horizon]
    );
    let created = 0;
    for (const row of rows) {
      // eslint-disable-next-line no-await-in-loop
      created += (await fillRepeat(row, { now })).length;
    }
    return created;
  }

  /** 멈추지 않은 모든 규칙 채우기 (서버 타이머·npm run repeats:fill). 반환: 새로 만든 일정 수 */
  const fillAllRepeats = ({ now = nowLocal() } = {}) => fillDueRepeats({ now });

  /** 일정을 볼 때: 그 동호회의 모자란 반복 날짜를 먼저 채운다. 오류가 나도 던지지 않는다 */
  async function fillClubRepeats(clubId) {
    try {
      return await fillDueRepeats({ clubId });
    } catch (err) {
      console.error(`❌ 반복 일정 채우기 실패(동호회 ${clubId}): ${err.message}`);
      return 0;
    }
  }

  /**
   * 여러 동호회 일정이 한꺼번에 보이는 곳(홈 번개 모임·게스트 모집)에서: 모든 규칙을 채우되,
   * 같은 서버에서 minIntervalMs(기본 10분) 안에 이미 돌렸으면 건너뛴다. 오류가 나도 던지지 않는다.
   */
  let lastAllFill = 0;
  let running = null;
  async function fillDueRepeatsThrottled({ minIntervalMs = 10 * 60 * 1000 } = {}) {
    if (running) return running;
    if (Date.now() - lastAllFill < minIntervalMs) return 0;
    lastAllFill = Date.now();
    running = fillDueRepeats()
      .catch((err) => {
        console.error(`❌ 반복 일정 채우기 실패: ${err.message}`);
        return 0;
      })
      .finally(() => {
        running = null;
      });
    return running;
  }

  return { fillRepeat, fillDueRepeats, fillAllRepeats, fillClubRepeats, fillDueRepeatsThrottled };
}

/**
 * 서버 안에서 반복 채우기를 돌린다: 지금 한 번, 그 뒤 intervalMs 마다.
 * 타이머는 unref 라서 이것 때문에 프로세스가 안 끝나는 일은 없다. 반환: 멈추는 함수
 */
function startRepeatScheduler(filler, { intervalMs = FILL_INTERVAL_MS, log = console.log, onError = console.error } = {}) {
  const run = () =>
    filler
      .fillAllRepeats()
      .then((n) => {
        if (n > 0) log(`🔁 반복 일정 ${n}개를 새로 만들었습니다.`);
      })
      .catch((err) => onError(`❌ 반복 일정 채우기 실패: ${err.message}`));
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

module.exports = { createRepeatFiller, startRepeatScheduler, FILL_INTERVAL_MS };
