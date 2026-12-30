/**
 * 위치 기준(near) 공용 함수 — 장소 목록(routes/venues.js)과 번개 모임(routes/schedules.js)이 같이 쓴다
 */

const NEAR_ERROR = 'near 는 위도,경도 숫자 2개로 보내 주세요.';

/** 'lat,lng' → { lat, lng } | null (위도 -90~90, 경도 -180~180) */
function parseNear(raw) {
  if (typeof raw !== 'string') return null;
  const parts = raw.split(',').map((x) => x.trim());
  if (parts.length !== 2 || parts.some((x) => x === '')) return null;
  const [lat, lng] = parts.map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

/**
 * 기준점에서 장소까지의 대략적인 거리(km) SQL 식. 자리표시자 3개는 distanceParams(near) 로 채운다.
 *   latSql, lngSql: 장소의 위도·경도 칸 (예: 'v.lat', 'v.lng'). 코드에 적은 칸 이름만 넣는다(사용자 입력 금지).
 * 위도 1도 ≈ 111.32km, 경도 1도 ≈ 111.32km × cos(위도)로 보는 평면 근사다.
 * 국내 수십 km 안에서는 하버사인과 차이가 1% 안팎이라 가까운 순 정렬에는 충분하고, PostGIS 없이 된다.
 */
function distanceKmSql(latSql, lngSql) {
  return `sqrt(power((${latSql} - ?::float8) * 111.32, 2)
               + power((${lngSql} - ?::float8) * 111.32 * cos(radians(?::float8)), 2))`;
}

/** distanceKmSql 의 자리표시자 값: 기준 위도, 기준 경도, 기준 위도 */
const distanceParams = (near) => [near.lat, near.lng, near.lat];

module.exports = { NEAR_ERROR, parseNear, distanceKmSql, distanceParams };
