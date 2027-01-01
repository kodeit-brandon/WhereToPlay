/**
 * 장소의 종목 목록. 서버가 sports(대표 종목이 맨 앞)를 주면 그것을, 없으면 대표 종목 하나만.
 * 한 장소에서 여러 종목을 할 수 있다 (예: 배드민턴 + 탁구를 하는 구민 체육센터).
 */
export function venueSports(venue) {
  if (!venue) return [];
  if (Array.isArray(venue.sports) && venue.sports.length) return venue.sports;
  return venue.sport ? [venue.sport] : [];
}

/** 이 장소에서 그 종목을 하는지 */
export const venueHasSport = (venue, sport) => venueSports(venue).includes(sport);

/**
 * 장소 수정에서 종목 하나를 켜거나 끈다. { sport(대표 종목), sports } → 바뀐 { sport, sports }
 * 대표 종목을 끄면 남은 종목 중 첫 번째가 대표가 되고, 하나도 없으면 대표는 '' 이다.
 */
export function toggleVenueSport({ sport, sports }, name) {
  const next = sports.includes(name) ? sports.filter((s) => s !== name) : [...sports, name];
  return { sport: next.includes(sport) ? sport : next[0] || '', sports: next };
}
