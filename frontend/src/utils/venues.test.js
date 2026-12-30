import { venueHasSport, venueSports } from './venues';

test('sports 가 있으면 그대로, 없으면 대표 종목 하나', () => {
  expect(venueSports({ sport: '배드민턴', sports: ['배드민턴', '탁구'] })).toEqual(['배드민턴', '탁구']);
  expect(venueSports({ sport: '풋살' })).toEqual(['풋살']);
  expect(venueSports({ sport: '풋살', sports: [] })).toEqual(['풋살']);
  expect(venueSports(null)).toEqual([]);
  expect(venueHasSport({ sport: '배드민턴', sports: ['배드민턴', '탁구'] }, '탁구')).toBe(true);
  expect(venueHasSport({ sport: '배드민턴' }, '탁구')).toBe(false);
});
