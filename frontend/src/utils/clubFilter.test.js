import {
  EMPTY_CLUB_FILTER,
  clubConditionLine,
  clubFilterParams,
  clubFilterSummary,
  countClubFilter,
  readClubFilter,
} from './clubFilter';

const read = (qs) => readClubFilter(new URLSearchParams(qs));

test('URL 에서 조건을 읽는다 (화면 순서로 정리)', () => {
  expect(read('')).toEqual(EMPTY_CLUB_FILTER);
  expect(read('skill=advanced,beginner&days=0,4,2&fee=30000')).toEqual({
    skills: ['beginner', 'advanced'],
    days: [2, 4, 0],
    feeMax: 30000,
  });
  expect(read('fee=0').feeMax).toBe(0); // 회비 없음은 '조건 없음'과 다르다
});

test('모르는 값은 버린다', () => {
  expect(read('skill=pro&days=9,x&fee=abc')).toEqual(EMPTY_CLUB_FILTER);
  expect(read('skill=pro,beginner&days=9,1').skills).toEqual(['beginner']);
});

test('조건 → URL 값 → 조건이 그대로 돌아온다', () => {
  const filter = { skills: ['intermediate'], days: [1, 0], feeMax: 0 };
  expect(clubFilterParams(filter)).toEqual({ skill: 'intermediate', days: '1,0', fee: '0' });
  expect(readClubFilter(new URLSearchParams(clubFilterParams(filter)))).toEqual(filter);
  expect(clubFilterParams(EMPTY_CLUB_FILTER)).toEqual({ skill: '', days: '', fee: '' });
});

test('고른 조건 수와 요약 문구', () => {
  expect(countClubFilter(EMPTY_CLUB_FILTER)).toBe(0);
  expect(clubFilterSummary(EMPTY_CLUB_FILTER)).toBe('');
  const filter = read('skill=beginner,intermediate&days=2,4&fee=0');
  expect(countClubFilter(filter)).toBe(3);
  expect(clubFilterSummary(filter)).toBe('초보·중수 · 화·목 · 회비 없음');
});

test('동호회 비교 한 줄', () => {
  expect(clubConditionLine({ skill_level: '초보~중수', activity_time: '매주 토', monthly_fee: 20000 })).toBe(
    '초보~중수 · 매주 토 · 월 20,000원'
  );
  expect(clubConditionLine({ skill_level: null, activity_time: null, monthly_fee: 0 })).toBe('회비 없음');
  expect(clubConditionLine({})).toBe('');
});
