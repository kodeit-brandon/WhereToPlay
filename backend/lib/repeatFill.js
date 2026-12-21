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
 *  - 서버가 늘 켜져 있지 않은 호스팅이면 하루 한 번 `npm run repeats:fill` 을 cron 으로 돌린다 (fill_repeats.js)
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

  /** 멈추지 않은 모든 규칙 채우기. 반환: 새로 만든 일정 수 */
  async function fillAllRepeats({ now = nowLocal() } = {}) {
    const rows = await dbAll(
      `SELECT ${REPEAT_COLUMNS} FROM schedule_repeats
       WHERE stopped_at IS NULL
         AND (until_date IS NULL OR generated_until IS NULL OR generated_until < until_date)
       ORDER BY id`
    );
    let created = 0;
    for (const row of rows) {
      // eslint-disable-next-line no-await-in-loop
      created += (await fillRepeat(row, { now })).length;
    }
    return created;
  }

  return { fillRepeat, fillAllRepeats };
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
