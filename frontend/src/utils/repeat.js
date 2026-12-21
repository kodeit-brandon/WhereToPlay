/**
 * 반복 일정 날짜 미리보기 (2026-12-21)
 * 서버 backend/lib/repeat.js 와 같은 규칙이다. 화면에서는 "몇 개가, 언제부터 언제까지 만들어지는지" 보여 주는 데만 쓰고,
 * 실제 날짜는 서버가 다시 계산한다.
 *   - weekdays: 0 일 ~ 6 토 (Date.getDay() 와 같다)
 *   - intervalWeeks: 1 매주, 2 격주 (격주는 첫 날짜가 있는 주를 1주차로 보고 한 주씩 건너뛴다)
 */
export const MAX_REPEAT_DAYS = 183; // 약 6개월
export const MAX_REPEAT_COUNT = 60;
/** 끝나는 날 없는 반복은 앞으로 8주치를 먼저 만들고 서버가 매일 이어서 채운다 (2026-12-21) */
export const REPEAT_HORIZON_DAYS = 56;
export const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
/** 요일 버튼 순서: 월 ~ 일 */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const DAY_MS = 86400000;

function parseDate(value) {
  const m = typeof value === 'string' && value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const date = new Date(t);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return t;
}
const formatDate = (t) => new Date(t).toISOString().slice(0, 10);
const mondayOf = (t) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY_MS;

/** 'YYYY-MM-DD' 의 요일 번호 (잘못된 날짜면 null) */
export function weekdayOf(date) {
  const t = parseDate(date);
  return t == null ? null : new Date(t).getUTCDay();
}

/** 'YYYY-MM-DD' + days */
export function addDays(date, days) {
  const t = parseDate(date);
  return t == null ? '' : formatDate(t + days * DAY_MS);
}

/** 반복 조건 → { dates } | { error } (서버와 같은 문구) */
export function expandRepeatDates(startDate, { weekdays = [], intervalWeeks = 1, until } = {}) {
  const start = parseDate(startDate);
  if (start == null) return { error: '모임 날짜를 올바르게 입력해 주세요.' };
  const days = [...new Set(weekdays.map(Number))];
  if (days.length === 0) return { error: '반복할 요일을 하나 이상 골라 주세요.' };
  const end = parseDate(until);
  if (end == null) return { error: '반복이 끝나는 날을 올바르게 입력해 주세요.' };
  if (end < start) return { error: '반복이 끝나는 날은 모임 날짜와 같거나 그 뒤여야 해요.' };
  if (end - start > MAX_REPEAT_DAYS * DAY_MS) {
    return { error: `반복 일정은 첫 날짜부터 ${MAX_REPEAT_DAYS}일(약 6개월) 안으로만 만들 수 있어요.` };
  }
  const firstMonday = mondayOf(start);
  const dates = [];
  for (let t = start; t <= end; t += DAY_MS) {
    const weekIndex = Math.round((mondayOf(t) - firstMonday) / (7 * DAY_MS));
    if (weekIndex % intervalWeeks === 0 && days.includes(new Date(t).getUTCDay())) dates.push(formatDate(t));
  }
  if (dates.length === 0) return { error: '고른 기간 안에 해당 요일이 없어요. 요일이나 끝나는 날을 바꿔 주세요.' };
  if (dates.length > MAX_REPEAT_COUNT) {
    return { error: `반복 일정은 한 번에 ${MAX_REPEAT_COUNT}개까지만 만들 수 있어요. 지금 조건이면 ${dates.length}개예요.` };
  }
  return { dates };
}

/**
 * 화면 미리보기: 끝나는 날이 있으면 그날까지 전부, 없으면(until 이 비어 있으면) 처음 만들어질 8주치.
 * 반환: { dates, endless } | { error }
 */
export function previewRepeat(startDate, { weekdays = [], intervalWeeks = 1, until } = {}) {
  if (until) return { ...expandRepeatDates(startDate, { weekdays, intervalWeeks, until }), endless: false };
  const end = addDays(startDate, REPEAT_HORIZON_DAYS - 1);
  if (!end) return { error: '모임 날짜를 올바르게 입력해 주세요.' };
  return { ...expandRepeatDates(startDate, { weekdays, intervalWeeks, until: end }), endless: true };
}

/** 반복 규칙 한 줄: '매주 화·목' / '격주 토' */
export function repeatLabel(repeat) {
  if (!repeat) return '';
  const days = WEEKDAY_ORDER.filter((d) => (repeat.weekdays || []).includes(d)).map((d) => WEEKDAY_LABELS[d]);
  return `${repeat.interval_weeks === 2 ? '격주' : '매주'} ${days.join('·')}`;
}

/** '2026-12-22' → '12월 22일 (화)' */
export function shortDate(date) {
  const t = parseDate(date);
  if (t == null) return '';
  const d = new Date(t);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WEEKDAY_LABELS[d.getUTCDay()]})`;
}
