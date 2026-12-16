/**
 * 동호회 공용 값 — 장소 API(routes/venues.js)와 동호회 API가 함께 쓴다.
 *
 * server.js 에서 분리했다(동작은 그대로). 동호회 API를 나눌 때 공용 함수를 이 파일에 모은다.
 */

/** 모집 상태 → 화면 표시 문구 */
const RECRUIT_STATUS_LABEL = {
  recruiting: '모집중',
  closing_soon: '마감임박',
  closed: '모집마감',
};

module.exports = { RECRUIT_STATUS_LABEL };
