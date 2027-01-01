import { toggleVenueSport, venueHasSport, venueSports } from './venues';

test('sports 가 있으면 그대로, 없으면 대표 종목 하나', () => {
  expect(venueSports({ sport: '배드민턴', sports: ['배드민턴', '탁구'] })).toEqual(['배드민턴', '탁구']);
  expect(venueSports({ sport: '풋살' })).toEqual(['풋살']);
  expect(venueSports({ sport: '풋살', sports: [] })).toEqual(['풋살']);
  expect(venueSports(null)).toEqual([]);
  expect(venueHasSport({ sport: '배드민턴', sports: ['배드민턴', '탁구'] }, '탁구')).toBe(true);
  expect(venueHasSport({ sport: '배드민턴' }, '탁구')).toBe(false);
});

test('종목 켜고 끄기: 대표 종목은 늘 고른 종목 안에 있다', () => {
  const gym = { sport: '배드민턴', sports: ['배드민턴', '농구'] };
  expect(toggleVenueSport(gym, '탁구')).toEqual({ sport: '배드민턴', sports: ['배드민턴', '농구', '탁구'] });
  expect(toggleVenueSport(gym, '농구')).toEqual({ sport: '배드민턴', sports: ['배드민턴'] });
  expect(toggleVenueSport(gym, '배드민턴')).toEqual({ sport: '농구', sports: ['농구'] });
  const none = toggleVenueSport({ sport: '축구', sports: ['축구'] }, '축구');
  expect(none).toEqual({ sport: '', sports: [] });
  expect(toggleVenueSport(none, '풋살')).toEqual({ sport: '풋살', sports: ['풋살'] });
});
