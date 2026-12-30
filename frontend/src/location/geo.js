/**
 * 거리 계산·표시 + 카카오 지역(행정구역) 헬퍼
 */

const EARTH_RADIUS_KM = 6371;
const toRad = (deg) => (deg * Math.PI) / 180;
const hasCoords = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

/** 두 좌표 사이 직선거리(km, 하버사인). 좌표가 없으면 null */
export function distanceKm(a, b) {
  if (!hasCoords(a) || !hasCoords(b)) return null;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 350m / 1.2km / 12km */
export function formatDistance(km) {
  if (km == null || !Number.isFinite(km)) return '';
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)}m`;
  if (km < 10) return `${km.toFixed(1)}km`;
  return `${Math.round(km)}km`;
}

/**
 * 각 항목에 distance(km)를 붙이고 가까운 순으로 정렬한 새 배열.
 * 좌표가 없는 항목은 원래 순서대로 맨 뒤에 둔다.
 */
export function withDistance(items, origin) {
  return (items || [])
    .map((item, i) => ({ item: { ...item, distance: distanceKm(origin, item) }, i }))
    .sort((a, b) => {
      const da = a.item.distance;
      const db = b.item.distance;
      if (da == null && db == null) return a.i - b.i;
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db || a.i - b.i;
    })
    .map(({ item }) => item);
}

/**
 * 중심 좌표에서 반경 radiusKm 정도를 덮는 사각 영역.
 * 장소 목록 API 의 bounds 파라미터 형식 'swLat,swLng,neLat,neLng' 문자열로 돌려준다.
 * 지도를 쓸 수 없을 때(카카오맵 로드 실패)나 홈 화면처럼 지도가 없는 곳에서 쓴다.
 */
export function boundsAround(center, radiusKm) {
  if (!hasCoords(center) || !(radiusKm > 0)) return '';
  const dLat = radiusKm / 111.32;
  const dLng = radiusKm / (111.32 * Math.max(0.01, Math.cos(toRad(center.lat))));
  return formatBounds({
    swLat: center.lat - dLat,
    swLng: center.lng - dLng,
    neLat: center.lat + dLat,
    neLng: center.lng + dLng,
  });
}

/** { swLat, swLng, neLat, neLng } → 'swLat,swLng,neLat,neLng' (소수 넷째 자리, 약 10m 단위) */
export function formatBounds({ swLat, swLng, neLat, neLng }) {
  const r = (n) => Math.round(n * 1e4) / 1e4;
  return [r(swLat), r(swLng), r(neLat), r(neLng)].join(',');
}

/** { lat, lng } → 'lat,lng' (소수 넷째 자리). API 의 near 파라미터 형식. 좌표가 없으면 빈 문자열 */
export function formatNear(point) {
  if (!hasCoords(point)) return '';
  const r = (n) => Math.round(n * 1e4) / 1e4;
  return `${r(point.lat)},${r(point.lng)}`;
}

/* ---------------- 카카오 지역 변환 ---------------- */

const LOAD_TIMEOUT_MS = 8000;
const SIDO_SHORT = {
  서울특별시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주',
  대전광역시: '대전', 울산광역시: '울산', 세종특별자치시: '세종시', 제주특별자치도: '제주',
};
const shortSido = (s = '') => SIDO_SHORT[s] || s;

/**
 * 행정구역 이름 → '구 + 동' 라벨
 * - 서울 강남구 역삼동 → '강남구 역삼동'
 * - 경기 성남시 분당구 정자동 → '분당구 정자동' (일반구가 있으면 구)
 * - 경기 화성시 반송동 → '화성시 반송동', 경기 가평군 가평읍 → '가평군 가평읍'
 * - 세종(시군구 없음) → '세종시 ○○동', 동이 없으면(구 단위 검색) → '서울 강남구'
 */
export function regionLabel({
  region_1depth_name: r1 = '',
  region_2depth_name: r2 = '',
  region_3depth_name: r3 = '',
  region_3depth_h_name: h3 = '', // 주소 검색에서 행정동만 있는 결과(예: 관악구 신사동, 은평구 신사1동)
} = {}) {
  const second = r2.trim().split(/\s+/).pop();
  const dong = (r3.trim() || h3.trim()).split(/\s+/)[0];
  if (second && dong) return `${second} ${dong}`;
  if (second) return `${shortSido(r1)} ${second}`.trim();
  return [shortSido(r1), dong].filter(Boolean).join(' ');
}

/** 카카오맵 SDK(services 포함)가 준비되면 kakao 객체를 돌려준다 */
export function loadKakaoServices() {
  return new Promise((resolve, reject) => {
    const kakao = window.kakao;
    if (!kakao?.maps?.load) {
      reject(new Error('KAKAO_UNAVAILABLE'));
      return;
    }
    const timer = setTimeout(() => reject(new Error('KAKAO_UNAVAILABLE')), LOAD_TIMEOUT_MS);
    kakao.maps.load(() => {
      clearTimeout(timer);
      if (kakao.maps.services?.Geocoder) resolve(kakao);
      else reject(new Error('KAKAO_UNAVAILABLE'));
    });
  });
}

/** 좌표 → { label, lat, lng } (법정동 기준, 예: 강남구 역삼동) */
export async function regionFromCoords(lat, lng) {
  const kakao = await loadKakaoServices();
  const geocoder = new kakao.maps.services.Geocoder();
  const result = await new Promise((resolve) => {
    geocoder.coord2RegionCode(lng, lat, (res, status) =>
      resolve(status === kakao.maps.services.Status.OK && Array.isArray(res) ? res : [])
    );
  });
  // B: 법정동(역삼동), H: 행정동(역삼1동) — 사람들이 흔히 부르는 법정동을 우선
  const region = result.find((r) => r.region_type === 'B') || result[0];
  const label = region && regionLabel(region);
  if (!label) throw new Error('REGION_NOT_FOUND');
  return { label, lat, lng };
}

const MAX_RESULTS = 8;
const searchAsync = (kakao, fn) =>
  new Promise((resolve) => {
    fn((res, status) => resolve(status === kakao.maps.services.Status.OK && Array.isArray(res) ? res : []));
  });

/**
 * 동네·주소 검색 → 후보 목록 [{ key, label, address, lat, lng, needsRegion }]
 * - 주소 검색(Geocoder.addressSearch): '역삼동', '강남구', '테헤란로 152' 등
 * - 결과가 없으면 장소 검색(Places.keywordSearch)으로 '잠실역' 같은 이름도 찾는다.
 *   장소 결과는 고를 때 좌표로 다시 '구 + 동'을 구한다(needsRegion).
 */
export async function searchRegions(query) {
  const kakao = await loadKakaoServices();
  const { services } = kakao.maps;
  const geocoder = new services.Geocoder();
  const docs = await searchAsync(kakao, (cb) => geocoder.addressSearch(query, cb, { size: MAX_RESULTS }));

  let list = docs.map((d) => {
    const region = d.address || d.road_address || {};
    return {
      key: `addr-${d.x}-${d.y}-${d.address_name}`,
      label: regionLabel(region),
      address: d.address_name,
      lat: Number(d.y),
      lng: Number(d.x),
      needsRegion: false,
    };
  });

  if (list.length === 0 && services.Places) {
    const places = await searchAsync(kakao, (cb) => new services.Places().keywordSearch(query, cb, { size: MAX_RESULTS }));
    list = places.map((p) => ({
      key: `place-${p.id || `${p.x}-${p.y}`}`,
      label: p.place_name,
      address: p.address_name || p.road_address_name || '',
      lat: Number(p.y),
      lng: Number(p.x),
      needsRegion: true,
    }));
  }

  // 같은 동네(라벨+주소)는 하나만
  const seen = new Set();
  return list
    .filter((r) => r.label && Number.isFinite(r.lat) && Number.isFinite(r.lng))
    .filter((r) => {
      const k = `${r.label}|${r.address}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, MAX_RESULTS);
}

/** 브라우저 현재 위치 (Promise). 실패 시 code: 'UNSUPPORTED' | 'DENIED' | 'UNAVAILABLE' | 'TIMEOUT' */
export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(Object.assign(new Error('UNSUPPORTED'), { code: 'UNSUPPORTED' }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        const code = { 1: 'DENIED', 2: 'UNAVAILABLE', 3: 'TIMEOUT' }[err?.code] || 'UNAVAILABLE';
        reject(Object.assign(new Error(code), { code }));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}
