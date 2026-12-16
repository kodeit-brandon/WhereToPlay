/**
 * 공공 데이터 체육시설 CSV → 장소(venues) 가져오기용 함수 모음 (scripts/import_facilities.js 가 쓴다)
 *
 * 지원하는 파일 두 가지 (공공데이터포털 data.go.kr 에서 내려받는다. 파일은 저장소에 넣지 않는다)
 *  1) 전국공공시설개방정보표준데이터 (format 'public', 출처 이름 'public_facility_open')
 *     - 한 줄 = 개방 시설 하나(예: '후정공원 배드민턴장'). 위도·경도가 들어 있다.
 *     - 같은 장소(개방장소명 + 주소)의 여러 줄은 장소 하나로 묶고, 종목을 모두 붙인다.
 *  2) 생활_등록체육시설업 (format 'biz', 출처 이름 'sports_facility_biz')
 *     - 한 줄 = 사업장 하나. 좌표는 투영 좌표 X/Y(EPSG:5174, 보정된 중부원점 Bessel)라서 위경도로 바꾼다.
 *     - 골프장·스키장·자동차경주장 같은 큰 시설 위주라 지금 6개 종목에 맞는 업종은 거의 없다.
 *
 * 파일 인코딩은 보통 CP949(EUC-KR). UTF-8 로 읽어 보고 깨지면 EUC-KR 로 읽는다.
 * 어떤 시설을 어떤 종목으로 볼지는 아래 표(TYPE_SPORTS, NAME_KEYWORDS ...)에서 정한다.
 */
const crypto = require('crypto');

const SOURCE_PUBLIC = 'public_facility_open';
const SOURCE_BIZ = 'sports_facility_biz';
const KOREA_BOUNDS = { minLat: 33, maxLat: 39, minLng: 124, maxLng: 132 };

/* ------------------------------------------------------------------ */
/* 파일 읽기                                                           */
/* ------------------------------------------------------------------ */

/** Buffer → 문자열. UTF-8 로 읽어서 깨진 글자가 있으면 EUC-KR(CP949) 로 다시 읽는다. 앞의 BOM 은 뗀다. */
function decodeBuffer(buf) {
  let text;
  let encoding = 'utf-8';
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    text = new TextDecoder('euc-kr').decode(buf);
    encoding = 'euc-kr';
  }
  return { text: text.replace(/^﻿/, ''), encoding };
}

/** 간단한 CSV 파서 (큰따옴표·줄바꿈 포함 칸 지원). 첫 줄을 머리글로 보고 객체 배열을 돌려준다. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) return { header: [], records: [] };
  const header = nonEmpty[0].map((h) => h.trim());
  const records = nonEmpty.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
  return { header, records };
}

/** 머리글로 파일 종류를 알아낸다: 'public' | 'biz' | null */
function detectFormat(header) {
  if (header.includes('개방시설명') && header.includes('위도') && header.includes('경도')) return 'public';
  if (header.includes('사업장명') && header.includes('좌표정보(X)') && header.includes('좌표정보(Y)')) return 'biz';
  return null;
}

/* ------------------------------------------------------------------ */
/* 종목 정하기                                                         */
/* ------------------------------------------------------------------ */

// 실내 체육관: 생활체육에서 가장 흔한 배드민턴을 대표 종목으로 (순서가 대표 종목 우선순위)
const INDOOR_GYM = ['배드민턴', '농구'];

/** 개방시설유형구분 값(‘+’로 여러 개 이어질 수 있다) → 종목 */
const TYPE_SPORTS = {
  축구장: ['축구', '풋살'],
  풋살경기장: ['풋살'],
  풋살장: ['풋살'],
  야구장: ['야구'],
  테니스장: ['테니스'],
  소프트테니스장: ['테니스'],
  배드맨턴장: ['배드민턴'],
  배드민턴장: ['배드민턴'],
  농구장: ['농구'],
  체육관: INDOOR_GYM,
  다목적체육관: INDOOR_GYM,
};

/** 유형이 '기타'·'다목적경기장' 같은 경우 시설 이름에서 찾는 말 (앞에서부터 모두 확인) */
const NAME_KEYWORDS = [
  [/풋살/, ['풋살']],
  [/축구/, ['축구', '풋살']],
  [/농구/, ['농구']],
  [/배드민턴|배드맨턴/, ['배드민턴']],
  [/테니스/, ['테니스']],
  [/야구/, ['야구']],
];

/** 이름에 이 말만 있고 위 종목 말이 없으면, 유형이 '체육관'이어도 넣지 않는다 (게이트볼장·수영장 등) */
const NON_TARGET = /게이트볼|수영|헬스|체력단련|탁구|볼링|스쿼시|골프|댄스|체조|유아체육|요가|에어로빅|궁도|국궁|씨름|당구|인라인|롤러|빙상|사격|승마|족구|배구|론볼|클라이밍|필라테스|무용|회랑|회의|강의|세미나|전시|공연/;

/** 이름에 종목 말이 있어도 운동하는 곳이 아닌 유형 (예: '축구센터 회의실') */
const ROOM_TYPE = /회의실|강의실|강당|다목적실|전시실|캠핑장|영화관|휴양림|문화회관|공연장|세미나실|동아리실|주민공유공간|공유주방/;

/** 이 유형들만 있을 때 시설 이름으로 종목을 찾는다 (족구장·골프장처럼 다른 운동 유형이면 이름을 보지 않는다) */
const FLEXIBLE_TYPES = ['기타', '다목적경기장', '다목적구장', '운동장', '다목적체육관', '체육관'];

/** 이름으로 실내 체육관·운동장을 알아보는 말 (유형이 다목적경기장·다목적구장·기타일 때만) */
const GYM_NAME = /체육관|체육센터|스포츠센터|체육문화센터|문화체육센터/;
const FIELD_NAME = /운동장|다목적\s*구장|복합구장|체육공원|주경기장|보조경기장/;

function sportsFromName(name) {
  const out = [];
  NAME_KEYWORDS.forEach(([re, sports]) => {
    if (re.test(name)) out.push(...sports);
  });
  return out;
}

/**
 * 공공시설 개방 한 줄 → { sports: [...], rule } (종목이 없으면 sports 가 빈 배열)
 * rule 은 어떤 규칙으로 정했는지 (dry-run 집계용)
 */
function sportsForPublicRow(r) {
  const type = (r['개방시설유형구분'] || '').trim();
  const name = `${r['개방시설명'] || ''} ${r['개방장소명'] || ''}`;
  const tokens = type
    .split('+')
    .map((t) => t.trim())
    .flatMap((t) => {
      const m = t.match(/^기타\((.+)\)$/);
      return m ? m[1].split(/[+,]/).map((x) => x.trim()) : [t];
    })
    .filter(Boolean);

  if (ROOM_TYPE.test(type)) return { sports: [], rule: `맞는 종목 없음: ${type}` };
  const typed = tokens.flatMap((t) => TYPE_SPORTS[t] || []);
  const nameUsable = tokens.length > 0 && tokens.every((t) => FLEXIBLE_TYPES.includes(t) || TYPE_SPORTS[t]);
  const fromName = nameUsable ? sportsFromName(name) : [];
  if (typed.length) {
    const gymOnly = tokens.every((t) => TYPE_SPORTS[t] === INDOOR_GYM || !TYPE_SPORTS[t]) && typed.every((s) => INDOOR_GYM.includes(s));
    // '체육관' 유형인데 이름이 게이트볼장·수영장처럼 다른 운동이면 빼고, 이름에 종목이 있으면 그 종목만
    if (gymOnly) {
      if (fromName.length) return { sports: uniq(fromName), rule: '체육관(이름의 종목)' };
      if (NON_TARGET.test(name)) return { sports: [], rule: '체육관이지만 다른 운동' };
      return { sports: INDOOR_GYM, rule: '체육관 → 농구·배드민턴' };
    }
    return { sports: uniq([...typed, ...fromName]), rule: `유형: ${tokens.filter((t) => TYPE_SPORTS[t]).join('+')}` };
  }

  // 유형으로 정할 수 없으면 이름으로
  if (fromName.length) return { sports: uniq(fromName), rule: '이름의 종목 말' };
  if (nameUsable && !NON_TARGET.test(name)) {
    if (GYM_NAME.test(name)) return { sports: INDOOR_GYM, rule: '이름: 체육관·체육센터 → 농구·배드민턴' };
    if (FIELD_NAME.test(name) && !/야외운동기구/.test(name)) return { sports: ['축구'], rule: '이름: 운동장·다목적구장 → 축구' };
  }
  return { sports: [], rule: `맞는 종목 없음: ${type || '(빈 값)'}` };
}

/** 등록체육시설업 한 줄 → { sports, rule }. 지금 6개 종목에 맞는 업종은 야구장·축구장·테니스장 정도뿐이다. */
const BIZ_TYPE_SPORTS = {
  야구장: ['야구'],
  축구장: ['축구', '풋살'],
  테니스장: ['테니스'],
  풋살장: ['풋살'],
};
function sportsForBizRow(r) {
  const type = (r['문화체육업종명'] || '').trim();
  const sports = BIZ_TYPE_SPORTS[type];
  if (sports) return { sports, rule: `업종: ${type}` };
  return { sports: [], rule: `맞는 종목 없음: ${type || '(빈 값)'}` };
}

const uniq = (arr) => [...new Set(arr)];

/* ------------------------------------------------------------------ */
/* 좌표 변환: EPSG:5174 (Korean 1985 / Modified Central Belt) → WGS84  */
/* ------------------------------------------------------------------ */

const BESSEL = { a: 6377397.155, f: 1 / 299.1528128 };
const WGS84 = { a: 6378137, f: 1 / 298.257223563 };
// EPSG:5174 매개변수 (proj4: +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel
//                      +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43)
const TM5174 = { lat0: 38, lon0: 127.0028902777778, k0: 1, x0: 200000, y0: 500000 };
const TOWGS84 = { dx: -115.8, dy: 474.99, dz: 674.11, rx: 1.16, ry: -2.31, rz: -1.63, ds: 6.43 };

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

function meridianArc(phi, a, e2) {
  const e4 = e2 * e2;
  const e6 = e4 * e2;
  return (
    a *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  );
}

/** 횡메르카토르 역변환 (Bessel 타원체 위의 위경도, 도 단위) */
function tmInverse(x, y, p = TM5174, ell = BESSEL) {
  const { a, f } = ell;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const M0 = meridianArc(rad(p.lat0), a, e2);
  const M = M0 + (y - p.y0) / p.k0;
  const mu = M / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const C1 = ep2 * cos1 * cos1;
  const T1 = tan1 * tan1;
  const N1 = a / Math.sqrt(1 - e2 * sin1 * sin1);
  const R1 = (a * (1 - e2)) / (1 - e2 * sin1 * sin1) ** 1.5;
  const D = (x - p.x0) / (N1 * p.k0);
  const lat =
    phi1 -
    ((N1 * tan1) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6) / 720);
  const lon =
    rad(p.lon0) +
    (D - ((1 + 2 * T1 + C1) * D ** 3) / 6 + ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5) / 120) /
      cos1;
  return { lat: deg(lat), lng: deg(lon) };
}

function toCartesian(latDeg, lngDeg, ell, h = 0) {
  const e2 = ell.f * (2 - ell.f);
  const lat = rad(latDeg);
  const lng = rad(lngDeg);
  const N = ell.a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  return {
    X: (N + h) * Math.cos(lat) * Math.cos(lng),
    Y: (N + h) * Math.cos(lat) * Math.sin(lng),
    Z: (N * (1 - e2) + h) * Math.sin(lat),
  };
}

function toGeodetic({ X, Y, Z }, ell) {
  const e2 = ell.f * (2 - ell.f);
  const lng = Math.atan2(Y, X);
  const p = Math.sqrt(X * X + Y * Y);
  let lat = Math.atan2(Z, p * (1 - e2));
  for (let i = 0; i < 10; i += 1) {
    const N = ell.a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
    const h = p / Math.cos(lat) - N;
    lat = Math.atan2(Z, p * (1 - (e2 * N) / (N + h)));
  }
  return { lat: deg(lat), lng: deg(lng) };
}

/** 7변수 Helmert 변환 (proj4 towgs84 의 position vector 방식) */
function helmert({ X, Y, Z }, t = TOWGS84) {
  const sec = Math.PI / (180 * 3600);
  const rx = t.rx * sec;
  const ry = t.ry * sec;
  const rz = t.rz * sec;
  const s = 1 + t.ds * 1e-6;
  return {
    X: t.dx + s * (X - rz * Y + ry * Z),
    Y: t.dy + s * (rz * X + Y - rx * Z),
    Z: t.dz + s * (-ry * X + rx * Y + Z),
  };
}

/** EPSG:5174 X/Y(미터) → WGS84 위경도 { lat, lng } (소수 6자리) */
function epsg5174ToWgs84(x, y) {
  const bessel = tmInverse(Number(x), Number(y));
  const wgs = toGeodetic(helmert(toCartesian(bessel.lat, bessel.lng, BESSEL)), WGS84);
  return { lat: Number(wgs.lat.toFixed(6)), lng: Number(wgs.lng.toFixed(6)) };
}

/* ------------------------------------------------------------------ */
/* 줄 → 장소                                                           */
/* ------------------------------------------------------------------ */

const inKorea = (lat, lng) =>
  Number.isFinite(lat) && Number.isFinite(lng) &&
  lat >= KOREA_BOUNDS.minLat && lat <= KOREA_BOUNDS.maxLat && lng >= KOREA_BOUNDS.minLng && lng <= KOREA_BOUNDS.maxLng;

const hashId = (...parts) => crypto.createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 16);
const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * 종목 순서(sportOrder: 종목명 배열)를 받아 대표 종목을 고른다: 점수가 가장 높은 종목, 같으면 종목 순서가 앞인 것
 */
function pickMainSport(counts, sportOrder) {
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || sportOrder.indexOf(a[0]) - sportOrder.indexOf(b[0]))[0][0];
}

/**
 * 공공시설 개방 파일의 줄들 → { venues, stats }
 * venues: [{ source, source_id, name, sport, sports, address, lat, lng, phone, description }]
 * stats: { rows, skippedNoSport, skippedBadCoords, rules: Map(rule → 줄 수), sportRows: Map(종목 → 줄 수) }
 */
function buildPublicVenues(records, sportOrder) {
  const stats = newStats(records.length);
  const groups = new Map();
  records.forEach((r) => {
    const { sports, rule } = sportsForPublicRow(r);
    bump(stats.rules, rule);
    if (!sports.length) {
      stats.skippedNoSport += 1;
      return;
    }
    const lat = Number(r['위도']);
    const lng = Number(r['경도']);
    if (!inKorea(lat, lng)) {
      stats.skippedBadCoords += 1;
      return;
    }
    sports.forEach((s) => bump(stats.sportRows, s));
    const place = squash(r['개방장소명']) || squash(r['개방시설명']);
    const address = squash(r['소재지도로명주소']) || squash(r['소재지지번주소']);
    const key = `${squash(r['제공기관코드'])}|${place}|${address}`;
    if (!groups.has(key)) groups.set(key, { key, place, address, rows: [] });
    groups.get(key).rows.push({ r, sports, lat, lng });
  });

  const venues = [...groups.values()].map((g) => {
    // 줄마다 첫 종목(예: 축구장 → 축구)에 1점, 나머지(풋살)에 0.5점을 줘서 대표 종목을 고른다
    const counts = new Map();
    g.rows.forEach(({ sports }) => sports.forEach((s, i) => counts.set(s, (counts.get(s) || 0) + (i === 0 ? 1 : 0.5))));
    const sport = pickMainSport(counts, sportOrder);
    const sports = [sport, ...[...counts.keys()].filter((s) => s !== sport).sort((a, b) => sportOrder.indexOf(a) - sportOrder.indexOf(b))];
    const first = g.rows[0];
    // 시설이 하나면 시설 이름('후정공원 배드민턴장'), 여러 개면 장소 이름('후정공원')
    const name = (g.rows.length === 1 ? squash(first.r['개방시설명']) : g.place) || g.place;
    const paid = g.rows.some(({ r }) => r['유료사용여부'] === 'Y');
    const free = g.rows.some(({ r }) => r['유료사용여부'] === 'N');
    const agency = squash(first.r['제공기관명']);
    return {
      source: SOURCE_PUBLIC,
      source_id: `${squash(first.r['제공기관코드'])}-${hashId(g.key)}`,
      name: name.slice(0, 60),
      sport,
      sports,
      address: g.address.slice(0, 200),
      lat: Number(first.lat.toFixed(6)),
      lng: Number(first.lng.toFixed(6)),
      phone: squash(first.r['사용안내전화번호']).slice(0, 20) || null,
      description: `공공시설 개방${agency ? `(${agency})` : ''} · ${paid && free ? '유료·무료 시설' : paid ? '유료' : '무료'}`,
    };
  });
  return { venues, stats };
}

/** 등록체육시설업 파일의 줄들 → { venues, stats }. 영업 중(영업상태코드 01)인 곳만. */
function buildBizVenues(records, sportOrder) {
  const stats = newStats(records.length);
  stats.skippedClosed = 0;
  const venues = [];
  records.forEach((r) => {
    if (r['영업상태코드'] && r['영업상태코드'] !== '01') {
      stats.skippedClosed += 1;
      bump(stats.rules, `폐업·휴업: ${r['영업상태명']}`);
      return;
    }
    const { sports, rule } = sportsForBizRow(r);
    bump(stats.rules, rule);
    if (!sports.length) {
      stats.skippedNoSport += 1;
      return;
    }
    const x = Number(r['좌표정보(X)']);
    const y = Number(r['좌표정보(Y)']);
    const { lat, lng } = Number.isFinite(x) && Number.isFinite(y) && x && y ? epsg5174ToWgs84(x, y) : {};
    if (!inKorea(lat, lng)) {
      stats.skippedBadCoords += 1;
      return;
    }
    sports.forEach((s) => bump(stats.sportRows, s));
    const sport = pickMainSport(new Map(sports.map((s) => [s, 1])), sportOrder);
    venues.push({
      source: SOURCE_BIZ,
      source_id: `${squash(r['개방자치단체코드'])}-${squash(r['관리번호'])}`,
      name: squash(r['사업장명']).slice(0, 60),
      sport,
      sports: [sport, ...sports.filter((s) => s !== sport)],
      address: (squash(r['도로명주소']) || squash(r['지번주소'])).slice(0, 200),
      lat,
      lng,
      phone: squash(r['전화번호']).slice(0, 20) || null,
      description: `등록 체육시설업 · ${squash(r['문화체육업종명'])}`,
    });
  });
  return { venues, stats };
}

/* ------------------------------------------------------------------ */
/* DB 에 넣기                                                          */
/* ------------------------------------------------------------------ */

/**
 * 장소들을 한 트랜잭션으로 넣는다 (pg Pool 을 받는다).
 * - (source, source_id) 가 같은 장소가 이미 있으면 이름·주소·좌표·전화·설명만 새 값으로 바꾼다.
 *   대표 종목과 승인 상태는 그대로 둔다 (관리자가 고친 값을 덮지 않기 위해). 종목은 없는 것만 더한다.
 * - 새 장소는 승인(approved) 상태, 제보자 없음(submitted_by NULL).
 * 반환: { inserted, updated, sportLinksAdded }
 */
async function applyVenues(pool, venues) {
  const client = await pool.connect();
  const result = { inserted: 0, updated: 0, sportLinksAdded: 0 };
  try {
    await client.query('BEGIN');
    /* eslint-disable no-await-in-loop */
    for (const v of venues) {
      const { rows } = await client.query(
        `INSERT INTO venues (name, sport, address, lat, lng, phone, description, status, source, source_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'approved', $8, $9)
         ON CONFLICT (source, source_id) DO UPDATE SET
           name = EXCLUDED.name, address = EXCLUDED.address, lat = EXCLUDED.lat, lng = EXCLUDED.lng,
           phone = EXCLUDED.phone, description = EXCLUDED.description
         RETURNING id, (xmax = 0) AS inserted`,
        [v.name, v.sport, v.address, v.lat, v.lng, v.phone, v.description, v.source, v.source_id]
      );
      const { id, inserted } = rows[0];
      result[inserted ? 'inserted' : 'updated'] += 1;
      for (const sport of v.sports) {
        const r = await client.query(
          'INSERT INTO venue_sports (venue_id, sport) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [id, sport]
        );
        // 새 장소의 대표 종목은 트리거가 이미 넣었으므로 여기서는 0 으로 센다
        result.sportLinksAdded += r.rowCount;
      }
    }
    /* eslint-enable no-await-in-loop */
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** 집계를 사람이 읽기 좋은 줄들로 */
function formatStats({ format, encoding, stats, venues }) {
  const lines = [];
  const multi = venues.filter((v) => v.sports.length > 1).length;
  lines.push(`파일 종류: ${format === 'public' ? '전국공공시설개방정보' : '등록체육시설업'} (인코딩 ${encoding})`);
  lines.push(`전체 줄: ${stats.rows}`);
  lines.push(`6개 종목에 맞는 줄: ${stats.rows - stats.skippedNoSport - (stats.skippedClosed || 0)}`);
  if (stats.skippedClosed) lines.push(`영업 중이 아니라 뺀 줄: ${stats.skippedClosed}`);
  lines.push(`맞는 종목이 없어 뺀 줄: ${stats.skippedNoSport}`);
  lines.push(`좌표가 없거나 국내 밖이라 뺀 줄: ${stats.skippedBadCoords}`);
  lines.push(`만들 장소: ${venues.length}곳 (종목 2개 이상 ${multi}곳)`);
  const perSport = new Map();
  const mainSport = new Map();
  venues.forEach((v) => {
    v.sports.forEach((s) => bump(perSport, s));
    bump(mainSport, v.sport);
  });
  lines.push(`종목별 장소 수(추가 종목 포함): ${[...perSport].map(([k, n]) => `${k} ${n}`).join(', ')}`);
  lines.push(`대표 종목별 장소 수: ${[...mainSport].map(([k, n]) => `${k} ${n}`).join(', ')}`);
  lines.push('규칙별 줄 수:');
  [...stats.rules]
    .sort((a, b) => b[1] - a[1])
    .forEach(([rule, n]) => lines.push(`  ${String(n).padStart(5)}  ${rule}`));
  return lines;
}

function newStats(rows) {
  return { rows, skippedNoSport: 0, skippedBadCoords: 0, rules: new Map(), sportRows: new Map() };
}
const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);

module.exports = {
  SOURCE_PUBLIC,
  SOURCE_BIZ,
  decodeBuffer,
  parseCsv,
  detectFormat,
  sportsForPublicRow,
  sportsForBizRow,
  epsg5174ToWgs84,
  buildPublicVenues,
  buildBizVenues,
  applyVenues,
  formatStats,
};
