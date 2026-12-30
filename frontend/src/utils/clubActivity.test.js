import { activityLines } from './clubActivity';

describe('activityLines', () => {
  test('활동 지표가 없으면(예전 서버) null', () => {
    expect(activityLines(undefined)).toBeNull();
    expect(activityLines(null)).toBeNull();
    expect(activityLines({})).toBeNull();
  });

  test('최근 일정이 없으면 "최근 한 달 일정 없음", 참석률 줄은 없다', () => {
    expect(activityLines({ recent_schedule_count: 0, avg_attendance: null, attendance_rate: null })).toEqual({
      volume: '최근 한 달 일정 없음',
      rate: null,
    });
  });

  test('일정 수, 반올림한 평균 인원, 참석률', () => {
    expect(activityLines({ recent_schedule_count: 8, avg_attendance: 12.4, attendance_rate: 41 })).toEqual({
      volume: '최근 한 달 일정 8번 · 평균 12명',
      rate: '41%',
    });
    expect(activityLines({ recent_schedule_count: 2, avg_attendance: 2.5, attendance_rate: 0 })).toEqual({
      volume: '최근 한 달 일정 2번 · 평균 3명',
      rate: '0%',
    });
  });

  test('평균·참석률이 비어 있으면 그 부분만 뺀다', () => {
    expect(activityLines({ recent_schedule_count: 3, avg_attendance: null, attendance_rate: null })).toEqual({
      volume: '최근 한 달 일정 3번',
      rate: null,
    });
  });
});
