import { addDays, expandRepeatDates, previewRepeat, repeatLabel, shortDate, weekdayOf } from './repeat';

// 2027-01-04 월, 01-05 화, 01-07 목 (서버 tests/scheduleRepeat.test.js 와 같은 예)
describe('반복 일정 날짜 미리보기', () => {
  test('매주 화·목', () => {
    expect(expandRepeatDates('2027-01-05', { weekdays: [2, 4], intervalWeeks: 1, until: '2027-01-31' }).dates).toEqual([
      '2027-01-05', '2027-01-07', '2027-01-12', '2027-01-14', '2027-01-19', '2027-01-21', '2027-01-26', '2027-01-28',
    ]);
  });

  test('격주', () => {
    expect(expandRepeatDates('2027-01-05', { weekdays: [2, 4], intervalWeeks: 2, until: '2027-01-31' }).dates).toEqual([
      '2027-01-05', '2027-01-07', '2027-01-19', '2027-01-21',
    ]);
    expect(expandRepeatDates('2027-01-07', { weekdays: [2, 4], intervalWeeks: 2, until: '2027-01-31' }).dates).toEqual([
      '2027-01-07', '2027-01-19', '2027-01-21',
    ]);
  });

  test('잘못된 조건', () => {
    expect(expandRepeatDates('2027-01-05', { weekdays: [], until: '2027-01-31' }).error).toContain('요일');
    expect(expandRepeatDates('2027-01-05', { weekdays: [2], until: '' }).error).toContain('끝나는 날');
    expect(expandRepeatDates('2027-01-05', { weekdays: [2], until: '2027-01-01' }).error).toContain('같거나 그 뒤');
    expect(expandRepeatDates('2027-01-05', { weekdays: [2], until: '2027-08-01' }).error).toContain('6개월');
    expect(expandRepeatDates('2027-01-05', { weekdays: [4], until: '2027-01-06' }).error).toContain('해당 요일이 없어요');
    expect(expandRepeatDates('2027-01-05', { weekdays: [0, 1, 2, 3, 4, 5, 6], until: '2027-03-31' }).error).toContain('60개까지만');
  });

  test('도우미', () => {
    expect(weekdayOf('2027-01-05')).toBe(2);
    expect(weekdayOf('bad')).toBeNull();
    expect(addDays('2027-01-05', 55)).toBe('2027-03-01');
    expect(shortDate('2027-01-05')).toBe('1월 5일 (화)');
  });
});

describe('끝나는 날 없는 반복 미리보기 (2026-12-21)', () => {
  test('끝나는 날이 없으면 첫 날짜부터 8주치', () => {
    const p = previewRepeat('2099-12-22', { weekdays: [2, 4], intervalWeeks: 1 });
    expect(p.endless).toBe(true);
    expect(p.dates).toHaveLength(16);
    expect(p.dates[0]).toBe('2099-12-22');
    expect(p.dates[15]).toBe('2100-02-11');
  });

  test('끝나는 날이 있으면 그날까지', () => {
    const p = previewRepeat('2099-12-22', { weekdays: [2], intervalWeeks: 1, until: '2099-12-29' });
    expect(p).toEqual({ dates: ['2099-12-22', '2099-12-29'], endless: false });
  });

  test('반복 규칙 한 줄', () => {
    expect(repeatLabel({ weekdays: [0, 2, 4], interval_weeks: 1 })).toBe('매주 화·목·일');
    expect(repeatLabel({ weekdays: [6], interval_weeks: 2 })).toBe('격주 토');
    expect(repeatLabel(null)).toBe('');
  });
});
