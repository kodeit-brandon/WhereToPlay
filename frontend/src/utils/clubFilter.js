/**
 * 동호회 조건(실력·활동 요일·월 회비) — 탐색 화면의 조건 시트와 URL, 서버 요청이 함께 쓴다 (2026-12-22)
 *
 * 조건은 URL 에 둔다: ?skill=beginner,intermediate&days=2,4&fee=30000
 * (동호회 화면에 갔다가 뒤로 와도 그대로 남는다. 서버에는 skill·days·fee_max 로 보낸다)
 */
import { WEEKDAY_LABELS, WEEKDAY_ORDER } from './repeat';

export const SKILL_OPTIONS = [
  { value: 'beginner', label: '초보' },
  { value: 'intermediate', label: '중수' },
  { value: 'advanced', label: '고수' },
];

/** 월 회비 상한(원). null 이면 상관없음 */
export const FEE_OPTIONS = [
  { value: null, label: '상관없음' },
  { value: 0, label: '회비 없음' },
  { value: 10000, label: '1만원 이하' },
  { value: 20000, label: '2만원 이하' },
  { value: 30000, label: '3만원 이하' },
  { value: 50000, label: '5만원 이하' },
];

export const EMPTY_CLUB_FILTER = { skills: [], days: [], feeMax: null };

const split = (raw) => (raw ? raw.split(',') : []);

/** URLSearchParams → 조건. 모르는 값은 버린다 (주소를 손으로 고쳐도 서버 오류가 나지 않게) */
export function readClubFilter(params) {
  const skills = split(params.get('skill'));
  const days = split(params.get('days')).filter((d) => /^[0-6]$/.test(d)).map(Number);
  const fee = params.get('fee');
  return {
    skills: SKILL_OPTIONS.map((o) => o.value).filter((v) => skills.includes(v)),
    days: WEEKDAY_ORDER.filter((d) => days.includes(d)),
    feeMax: FEE_OPTIONS.find((o) => o.value !== null && String(o.value) === fee)?.value ?? null,
  };
}

/** 조건 → URL 에 넣을 값 (빈 문자열이면 지운다) */
export function clubFilterParams({ skills, days, feeMax }) {
  return { skill: skills.join(','), days: days.join(','), fee: feeMax === null ? '' : String(feeMax) };
}

/** 고른 조건 종류의 수 (실력·요일·회비, 0~3) */
export const countClubFilter = ({ skills, days, feeMax }) =>
  Number(skills.length > 0) + Number(days.length > 0) + Number(feeMax !== null);

/** '초보·중수 · 화·목 · 3만원 이하' (조건이 없으면 '') */
export function clubFilterSummary({ skills, days, feeMax }) {
  return [
    SKILL_OPTIONS.filter((o) => skills.includes(o.value)).map((o) => o.label).join('·'),
    WEEKDAY_ORDER.filter((d) => days.includes(d)).map((d) => WEEKDAY_LABELS[d]).join('·'),
    feeMax === null ? '' : FEE_OPTIONS.find((o) => o.value === feeMax)?.label,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** 동호회 비교 한 줄: '초보~중수 · 매주 토 09:00~12:00 · 월 20,000원'. 서버가 값을 안 주면 그 칸은 뺀다 */
export function clubConditionLine(club) {
  const fee =
    typeof club.monthly_fee !== 'number' ? '' : club.monthly_fee > 0 ? `월 ${club.monthly_fee.toLocaleString()}원` : '회비 없음';
  return [club.skill_level, club.activity_time, fee].filter(Boolean).join(' · ');
}
