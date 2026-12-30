/**
 * 요청 값 검사 공용 함수 (server.js 에서 분리)
 */

/** 빈 값이면 null, 아니면 min~max 범위의 정수인지 검사. 실패 시 undefined */
function optionalInt(value, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
}

/** 양의 정수 ID 이면 숫자, 아니면 null */
function idParamPlain(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

module.exports = { optionalInt, idParamPlain };
