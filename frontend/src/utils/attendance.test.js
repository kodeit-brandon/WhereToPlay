import { attendanceLines } from './attendance';

const NOW = new Date(2027, 0, 5);
const member = (extra) => ({
  schedule_count: 4, attend: 3, absent: 0, maybe: 0, no_response: 1, attendance_rate: 75, last_attended_at: '2027-01-02 19:00:00', ...extra,
});

test('참석 횟수·참석률·마지막 참석일을 문구로 바꾼다', () => {
  expect(attendanceLines(member(), NOW)).toEqual({
    count: '4번 중 3번', rate: '75%', detail: '마지막 참석 1월 2일 · 응답 없음 1번',
  });
  expect(attendanceLines(member({ no_response: 0 }), NOW).detail).toBe('마지막 참석 1월 2일');
});

test('해가 다르면 연도를 붙이고, 참석한 적이 없으면 그렇게 적는다', () => {
  expect(attendanceLines(member({ no_response: 0, last_attended_at: '2026-12-03 19:00:00' }), NOW).detail).toBe(
    '마지막 참석 2026년 12월 3일'
  );
  expect(attendanceLines(member({ attend: 0, attendance_rate: 0, no_response: 4, last_attended_at: null }), NOW)).toEqual({
    count: '4번 중 0번', rate: '0%', detail: '참석한 일정 없음 · 응답 없음 4번',
  });
});

test('가입한 뒤 열린 일정이 없으면 숫자를 숨긴다', () => {
  const none = { schedule_count: 0, attend: 0, no_response: 0, attendance_rate: null, last_attended_at: null };
  expect(attendanceLines(member(none), NOW)).toEqual({ count: null, rate: null, detail: '가입한 뒤 열린 일정이 없어요' });
});
