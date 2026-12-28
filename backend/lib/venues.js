/**
 * 장소 공용 함수 — 장소 제보(routes/venues.js), 동호회 개설(new_venue), 관리자 장소 수정(routes/admin.js)이 함께 쓴다.
 *
 * server.js 에서 분리했다(동작은 그대로).
 *
 * 사용 예)
 *   const { createVenueHelpers, MAX_PENDING_REPORTS } = require('./lib/venues');
 *   const { parseNewVenue, findNearbyVenue } = createVenueHelpers({ dbGet, dbRun });
 */

// 종목 목록은 sports 테이블에서 관리한다 (관리자 /admin/sports). venues.sport 에는 대표 종목명,
// venue_sports 에는 그 장소의 모든 종목(대표 종목 포함)이 저장된다.
const MAX_PENDING_REPORTS = 10; // 한 사람이 동시에 승인 대기로 둘 수 있는 제보 수 (도배 방지)
// 대한민국 영역 대략적인 범위
const KOREA_BOUNDS = { minLat: 33, maxLat: 39, minLng: 124, maxLng: 132 };

/**
 * 장소 v 의 모든 종목 배열 (대표 종목 먼저, 나머지는 종목 노출 순서) — SELECT 안에 끼워 쓴다.
 * 예) SELECT v.id, ${VENUE_SPORTS_SQL} AS sports FROM venues v
 */
const VENUE_SPORTS_SQL = `ARRAY(SELECT vs.sport FROM venue_sports vs JOIN sports s ON s.name = vs.sport
               WHERE vs.venue_id = v.id ORDER BY (vs.sport = v.sport) DESC, s.sort_order, s.id)`;
const MAX_VENUE_SPORTS = 10;
// 장소 이름·주소 길이. 사용자 제보는 짧게, 관리자는 가져온 공공 데이터(lib/facilityImport.js)의 긴 이름도 저장할 수 있게
const REPORT_LIMITS = { name: 30, address: 100 };
const ADMIN_LIMITS = { name: 60, address: 200 };

/** DB 헬퍼(db.js 의 dbGet, dbRun)를 받아 장소 함수들을 만든다. */
function createVenueHelpers({ dbGet, dbRun }) {
  /**
   * 새 장소 입력값 검증. 반환: { data: { name, sport, address, description, lat, lng } } | { error }
   * 종목은 sports 테이블의 활성 종목이어야 한다. (관리자 수정은 allowInactive 로 비활성 종목도 허용,
   * limits 로 이름·주소 길이를 넉넉히)
   */
  async function parseNewVenue(raw, { allowInactive = false, limits = REPORT_LIMITS } = {}) {
    const b = raw || {};
    const name = String(b.name || '').trim();
    const sport = String(b.sport || '').trim();
    const address = String(b.address || '').trim();
    const description = b.description ? String(b.description).trim() : null;
    const lat = Number(b.lat);
    const lng = Number(b.lng);

    if (name.length < 2 || name.length > limits.name) return { error: `장소 이름은 2~${limits.name}자로 입력해 주세요.` };
    const sportRow = sport ? await dbGet('SELECT is_active FROM sports WHERE name = ?', [sport]) : null;
    if (!sportRow || (!allowInactive && sportRow.is_active !== 1)) return { error: '장소의 종목을 선택해 주세요.' };
    if (b.lat === '' || b.lng === '' || b.lat == null || b.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return { error: '지도에서 장소 위치를 선택해 주세요.' };
    }
    if (lat < KOREA_BOUNDS.minLat || lat > KOREA_BOUNDS.maxLat || lng < KOREA_BOUNDS.minLng || lng > KOREA_BOUNDS.maxLng) {
      return { error: '국내 위치만 등록할 수 있어요.' };
    }
    if (!address || address.length > limits.address) return { error: `주소는 1~${limits.address}자로 입력해 주세요.` };
    if (description && description.length > 200) return { error: '장소 설명은 200자 이내로 입력해 주세요.' };
    // 위경도는 소수점 6자리(약 10cm)까지만 저장
    return { data: { name, sport, address, description, lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) } };
  }

  /** 같은 이름의 장소가 근처(약 100m 이내)에 이미 있거나 제보돼 있는지 */
  const findNearbyVenue = (name, lat, lng) =>
    dbGet(
      `SELECT id, name, status FROM venues
       WHERE name = ? AND status IN ('pending', 'approved')
         AND ABS(lat - ?) < 0.001 AND ABS(lng - ?) < 0.001
       ORDER BY CASE status WHEN 'approved' THEN 0 ELSE 1 END
       LIMIT 1`,
      [name, lat, lng]
    );

  /** 이 사람이 제보해서 승인 대기 중인 장소 수 */
  const countPendingReports = async (userId) =>
    (await dbGet("SELECT COUNT(*) AS cnt FROM venues WHERE submitted_by = ? AND status = 'pending'", [userId])).cnt;

  /** 승인 대기(pending) 장소로 저장하고 새 장소 ID를 돌려준다 */
  const insertPendingVenue = async (v, userId) =>
    (
      await dbRun(
        `INSERT INTO venues (name, sport, address, lat, lng, description, status, submitted_by)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [v.name, v.sport, v.address, v.lat, v.lng, v.description, userId]
      )
    ).lastID;

  return { parseNewVenue, findNearbyVenue, countPendingReports, insertPendingVenue };
}

module.exports = { MAX_PENDING_REPORTS, MAX_VENUE_SPORTS, ADMIN_LIMITS, KOREA_BOUNDS, VENUE_SPORTS_SQL, createVenueHelpers };
