/**
 * 반복 일정 날짜 펼치기 (2026-12-21, 브랜든 요청: "일주일에 두번 정기적으로 모임")
 *
 * 일정 등록 화면에서 '반복'을 고르면 요일 여러 개(예: 화·목), 매주/격주, 끝나는 날을 받는다.
 * 서버는 그 조건으로 날짜를 모두 펼쳐 일정을 날짜마다 따로 만든다(각자 수정·삭제·게스트 필요 설정 가능).
 * 반복 묶음을 따로 저장하지 않으므로 DB 구조는 바뀌지 않는다.
 *
 * 날짜는 'YYYY-MM-DD' 문자열로만 다룬다(시간대 영향을 받지 않게 UTC 자정으로 계산).
 * 요일 번호는 자바스크립트 getDay() 와 같다: 0 일, 1 월, … 6 토.
 *
 * 사용 예)
 *   expandRepeatDates('2026-12-22', { weekdays: [2, 4], interval_weeks: 1, until: '2027-01-31' })
 *   → { dates: ['2026-12-22', '2026-12-24', '2026-12-29', ...] }
 */

/** 반복으로 만들 수 있는 기간: 첫 날짜부터 이 날수 안 (약 6개월) */
const MAX_REPEAT_DAYS = 183;
/** 한 번에 만들 수 있는 일정 개수 (주 2회 6개월 = 52개를 넉넉히 넘게) */
const MAX_REPEAT_COUNT = 60;

const DAY_MS = 86400000;

/** 'YYYY-MM-DD' → UTC 자정 ms (잘못된 날짜면 null) */
function parseDate(value) {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const date = new Date(t);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return t;
}

const formatDate = (t) => new Date(t).toISOString().slice(0, 10);

/** 그 날이 속한 주의 월요일 (격주 계산 기준) */
const mondayOf = (t) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY_MS;

/**
 * 반복 조건 → 날짜 목록
 * startDate: 'YYYY-MM-DD' (일정 양식의 모임 날짜, 이 날부터 센다)
 * repeat: { weekdays: [0~6, ...], interval_weeks: 1(매주) | 2(격주), until: 'YYYY-MM-DD' }
 * 격주는 첫 날짜가 있는 주를 1주차로 보고 1·3·5…주차에 만든다.
 * 반환: { dates } | { error }
 */
function expandRepeatDates(startDate, repeat) {
  const start = parseDate(startDate);
  if (start == null) return { error: '모임 날짜를 올바르게 입력해 주세요.' };
  const r = repeat || {};

  const rawDays = Array.isArray(r.weekdays) ? r.weekdays : [];
  const weekdays = [...new Set(rawDays.map(Number))];
  if (weekdays.length === 0 || weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    return { error: '반복할 요일을 하나 이상 골라 주세요.' };
  }
  const interval = Number(r.interval_weeks ?? 1);
  if (interval !== 1 && interval !== 2) return { error: '반복 주기는 매주 또는 격주만 고를 수 있어요.' };

  const until = parseDate(r.until);
  if (until == null) return { error: '반복이 끝나는 날을 올바르게 입력해 주세요.' };
  if (until < start) return { error: '반복이 끝나는 날은 모임 날짜와 같거나 그 뒤여야 해요.' };
  if (until - start > MAX_REPEAT_DAYS * DAY_MS) {
    return { error: `반복 일정은 첫 날짜부터 ${MAX_REPEAT_DAYS}일(약 6개월) 안으로만 만들 수 있어요.` };
  }

  const firstMonday = mondayOf(start);
  const dates = [];
  for (let t = start; t <= until; t += DAY_MS) {
    const weekIndex = Math.round((mondayOf(t) - firstMonday) / (7 * DAY_MS));
    if (weekIndex % interval === 0 && weekdays.includes(new Date(t).getUTCDay())) dates.push(formatDate(t));
  }
  if (dates.length === 0) return { error: '고른 기간 안에 해당 요일이 없어요. 요일이나 끝나는 날을 바꿔 주세요.' };
  if (dates.length > MAX_REPEAT_COUNT) {
    return { error: `반복 일정은 한 번에 ${MAX_REPEAT_COUNT}개까지만 만들 수 있어요. 지금 조건이면 ${dates.length}개예요.` };
  }
  return { dates };
}

module.exports = { expandRepeatDates, MAX_REPEAT_DAYS, MAX_REPEAT_COUNT };
