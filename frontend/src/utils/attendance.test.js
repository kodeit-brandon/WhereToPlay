import { attendanceLines, scheduleAttendanceLines } from './attendance';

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

test('일정별 참석 인원을 문구로 바꾸고, 0명인 항목과 없는 정원·장소는 뺀다', () => {
  const schedule = {
    start_at: '2026-12-20 19:00:00', venue_name: '잠실 배드민턴 체육관', capacity: 16,
    attend: 10, guests: 2, total: 12, maybe: 1, absent: 3, no_response: 4,
  };
  expect(scheduleAttendanceLines(schedule)).toEqual({
    when: '12월 20일 (일) 19:00 · 잠실 배드민턴 체육관', joined: '12명', capacity: '정원 16명',
    detail: '회원 10명 · 게스트 2명 · 불참 3명 · 미정 1명 · 응답 없음 4명',
  });
  expect(
    scheduleAttendanceLines({
      ...schedule, venue_name: null, capacity: null, attend: 0, guests: 0, total: 0, maybe: 0, absent: 0, no_response: 0,
    })
  ).toEqual({ when: '12월 20일 (일) 19:00', joined: '0명', capacity: null, detail: '회원 0명' });
});
