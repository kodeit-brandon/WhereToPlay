/**
 * 공공 데이터 체육시설 가져오기 (lib/facilityImport.js) 테스트
 * 실제 CSV 는 저장소에 넣지 않으므로 같은 머리글의 작은 예시로 확인한다.
 */
const f = require('../lib/facilityImport');
const { loadTestServer } = require('./helpers');

const SPORT_ORDER = ['배드민턴', '풋살', '축구', '농구', '테니스', '배구', '야구'];

const PUBLIC_HEADER =
  '개방시설명,개방장소명,개방시설유형구분,휴관일,평일운영시작시각,평일운영종료시각,주말운영시작시각,주말운영종료시각,' +
  '유료사용여부,사용기준시간,사용료,초과사용단위시간,초과사용료,수용가능인원수,면적,부대시설정보,신청방법구분,시설사진정보,' +
  '소재지도로명주소,소재지지번주소,관리기관명,담당부서명,사용안내전화번호,홈페이지주소,위도,경도,데이터기준일자,제공기관코드,제공기관명';

/** 공공시설 개방 한 줄 (필요한 칸만 채운다) */
function publicLine({ name, place, type, road = '', jibun = '서울 어딘가 1', lat = '37.5', lng = '127.0', paid = 'Y', code = '3000000' }) {
  const cols = Object.fromEntries(PUBLIC_HEADER.split(',').map((h) => [h, '']));
  Object.assign(cols, {
    개방시설명: name,
    개방장소명: place,
    개방시설유형구분: type,
    유료사용여부: paid,
    소재지도로명주소: road,
    소재지지번주소: jibun,
    사용안내전화번호: '02-000-0000',
    위도: lat,
    경도: lng,
    제공기관코드: code,
    제공기관명: '서울특별시 어딘구',
  });
  return Object.values(cols)
    .map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v))
    .join(',');
}
const publicCsv = (lines) => [PUBLIC_HEADER, ...lines.map(publicLine)].join('\r\n');
const row = (o) => f.parseCsv(publicCsv([o])).records[0];

describe('파일 읽기', () => {
  test('UTF-8 이 아니면 EUC-KR(CP949) 로 읽는다', () => {
    expect(f.decodeBuffer(Buffer.from('﻿가나', 'utf8'))).toEqual({ text: '가나', encoding: 'utf-8' });
    expect(f.decodeBuffer(Buffer.from([0xb0, 0xa1, 0xb3, 0xaa]))).toEqual({ text: '가나', encoding: 'euc-kr' });
  });

  test('CSV: 따옴표 안의 쉼표·줄바꿈·따옴표, CRLF, 빈 줄을 처리한다', () => {
    const { header, records } = f.parseCsv('a,b,c\r\n1,"x, y","줄\n바꿈"\r\n\r\n2,"say ""hi""",\n');
    expect(header).toEqual(['a', 'b', 'c']);
    expect(records).toEqual([
      { a: '1', b: 'x, y', c: '줄\n바꿈' },
      { a: '2', b: 'say "hi"', c: '' },
    ]);
  });

  test('머리글로 파일 종류를 알아낸다', () => {
    expect(f.detectFormat(PUBLIC_HEADER.split(','))).toBe('public');
    expect(f.detectFormat(['사업장명', '좌표정보(X)', '좌표정보(Y)'])).toBe('biz');
    expect(f.detectFormat(['이름', '주소'])).toBeNull();
  });
});

describe('공공시설 개방: 종목 정하기', () => {
  const sportsOf = (o) => f.sportsForPublicRow(row(o)).sports;

  test('유형으로 정한다 (여러 유형이 + 로 이어져도)', () => {
    expect(sportsOf({ name: 'A공원 축구장', place: 'A공원', type: '축구장' })).toEqual(['축구', '풋살']);
    expect(sportsOf({ name: 'A 풋살장', place: 'A', type: '풋살경기장' })).toEqual(['풋살']);
    expect(sportsOf({ name: 'A 배드민턴장', place: 'A', type: '배드맨턴장' })).toEqual(['배드민턴']);
    expect(sportsOf({ name: 'A', place: 'A', type: '배드맨턴장+농구장' })).toEqual(['배드민턴', '농구']);
    expect(sportsOf({ name: 'A', place: 'A', type: '테니스장+축구장' })).toEqual(['테니스', '축구', '풋살']);
    expect(sportsOf({ name: 'A 야구장', place: 'A', type: '야구장' })).toEqual(['야구']);
  });

  test('체육관은 배드민턴·농구, 이름이 다른 운동(헬스장·수영장 등)이면 뺀다', () => {
    expect(sportsOf({ name: 'B구민체육관', place: 'B', type: '체육관' })).toEqual(['배드민턴', '농구']);
    expect(sportsOf({ name: 'B국민체육센터 수영장', place: 'B', type: '체육관' })).toEqual([]);
    expect(sportsOf({ name: 'B체육관 배드민턴장', place: 'B', type: '체육관' })).toEqual(['배드민턴']);
  });

  test("유형이 '기타'·'다목적경기장'이면 이름으로 정한다", () => {
    expect(sportsOf({ name: 'C공원 농구장', place: 'C공원', type: '기타' })).toEqual(['농구']);
    expect(sportsOf({ name: 'C 공설운동장', place: 'C', type: '다목적경기장' })).toEqual(['축구']);
    expect(sportsOf({ name: 'C국민체육센터', place: 'C', type: '다목적경기장' })).toEqual(['배드민턴', '농구']);
    expect(sportsOf({ name: 'C 게이트볼장', place: 'C', type: '기타' })).toEqual([]);
    expect(sportsOf({ name: 'C리 야외운동기구', place: 'C리', type: '기타' })).toEqual([]);
  });

  test('회의실·강당 같은 방이나 족구장처럼 다른 운동 유형은 이름에 종목이 있어도 넣지 않는다', () => {
    expect(sportsOf({ name: 'D축구센터 회의실', place: 'D', type: '회의실' })).toEqual([]);
    expect(sportsOf({ name: 'D테니스장 족구장', place: 'D', type: '족구장' })).toEqual([]);
    expect(sportsOf({ name: 'D 강당', place: 'D', type: '강당' })).toEqual([]);
  });
});

describe('공공시설 개방: 장소로 묶기', () => {
  const lines = [
    { name: '후정공원 배드민턴장', place: '후정공원', type: '배드맨턴장', road: '부천시 후정로 1' },
    { name: '후정공원 농구장', place: '후정공원', type: '농구장', road: '부천시 후정로 1', paid: 'N' },
    { name: '후정공원 농구장2', place: '후정공원', type: '농구장', road: '부천시 후정로 1' },
    { name: '혼자 풋살장', place: '혼자', type: '풋살경기장', road: '', jibun: '어딘가 3' },
    { name: '바다 위 축구장', place: '바다', type: '축구장', lat: '41.2', lng: '134.5' },
    { name: '회의실', place: '구청', type: '회의실' },
  ];

  test('같은 장소의 시설을 한 곳으로 묶고 종목을 모두 붙인다', () => {
    const { venues, stats } = f.buildPublicVenues(f.parseCsv(publicCsv(lines)).records, SPORT_ORDER);
    expect(stats).toMatchObject({ rows: 6, skippedNoSport: 1, skippedBadCoords: 1 });
    expect(venues).toHaveLength(2);
    const park = venues.find((v) => v.name === '후정공원');
    expect(park).toMatchObject({
      source: f.SOURCE_PUBLIC,
      sport: '농구', // 줄이 더 많은 종목
      sports: ['농구', '배드민턴'],
      address: '부천시 후정로 1',
      description: '공공시설 개방(서울특별시 어딘구) · 유료·무료 시설',
    });
    // 시설이 하나면 시설 이름, 도로명주소가 없으면 지번주소
    expect(venues.find((v) => v.name === '혼자 풋살장')).toMatchObject({ address: '어딘가 3', sports: ['풋살'], description: '공공시설 개방(서울특별시 어딘구) · 유료' });
  });

  test('축구장의 대표 종목은 축구 (풋살은 추가 종목)', () => {
    const { venues } = f.buildPublicVenues(f.parseCsv(publicCsv([{ name: 'E 축구장', place: 'E', type: '축구장' }])).records, SPORT_ORDER);
    expect(venues[0]).toMatchObject({ sport: '축구', sports: ['축구', '풋살'] });
  });

  test('출처 번호는 다시 읽어도 같고, 장소마다 다르다', () => {
    const a = f.buildPublicVenues(f.parseCsv(publicCsv(lines)).records, SPORT_ORDER).venues;
    const b = f.buildPublicVenues(f.parseCsv(publicCsv([...lines].reverse())).records, SPORT_ORDER).venues;
    const ids = (vs) => vs.map((v) => v.source_id).sort();
    expect(ids(a)).toEqual(ids(b));
    expect(new Set(ids(a)).size).toBe(2);
    a.forEach((v) => expect(v.source_id).toMatch(/^3000000-[0-9a-f]{16}$/));
  });
});

describe('등록체육시설업', () => {
  test('EPSG:5174 좌표를 위경도로 바꾼다 (코리아인터내셔널서킷, 영암)', () => {
    const { lat, lng } = f.epsg5174ToWgs84('146580.460982833', '137028.3551875');
    // 실제 위치 약 북위 34.733, 동경 126.417
    expect(Math.abs(lat - 34.733)).toBeLessThan(0.01);
    expect(Math.abs(lng - 126.417)).toBeLessThan(0.01);
  });

  test('영업 중인 곳 중 6개 종목 업종만 장소로 만든다', () => {
    const base = { 개방자치단체코드: '3000000', 영업상태명: '영업/정상', 도로명주소: '서울 어딘가 9', 전화번호: '', '좌표정보(X)': '200000', '좌표정보(Y)': '450000' };
    const records = [
      { ...base, 관리번호: '1', 사업장명: '어딘가 야구장', 문화체육업종명: '야구장', 영업상태코드: '01' },
      { ...base, 관리번호: '2', 사업장명: '어딘가 골프장', 문화체육업종명: '골프장', 영업상태코드: '01' },
      { ...base, 관리번호: '3', 사업장명: '문 닫은 야구장', 문화체육업종명: '야구장', 영업상태코드: '03', 영업상태명: '폐업' },
    ];
    const { venues, stats } = f.buildBizVenues(records, SPORT_ORDER);
    expect(stats).toMatchObject({ rows: 3, skippedClosed: 1, skippedNoSport: 1 });
    expect(venues).toHaveLength(1);
    expect(venues[0]).toMatchObject({ source: f.SOURCE_BIZ, source_id: '3000000-1', sport: '야구', name: '어딘가 야구장' });
    expect(venues[0].lat).toBeGreaterThan(37);
    expect(venues[0].lat).toBeLessThan(37.7);
  });
});

describe('DB 에 넣기 (applyVenues)', () => {
  let db;
  let close;
  beforeAll(() => {
    ({ db, close } = loadTestServer());
  });
  afterAll(() => close());

  test('새 장소는 승인 상태로 넣고, 다시 넣으면 장소가 늘지 않고 내용만 바뀐다', async () => {
    const lines = [
      { name: 'F공원 배드민턴장', place: 'F공원', type: '배드맨턴장', road: 'F로 1' },
      { name: 'F공원 농구장', place: 'F공원', type: '농구장', road: 'F로 1' },
      { name: 'G 축구장', place: 'G', type: '축구장', road: 'G로 1' },
    ];
    const { venues } = f.buildPublicVenues(f.parseCsv(publicCsv(lines)).records, SPORT_ORDER);
    const first = await f.applyVenues(db.pool, venues);
    expect(first).toMatchObject({ inserted: 2, updated: 0 });

    const rows = await db.dbAll(
      `SELECT v.name, v.sport, v.status, v.submitted_by,
              ARRAY(SELECT sport FROM venue_sports vs WHERE vs.venue_id = v.id ORDER BY sport) AS sports
       FROM venues v WHERE v.source = ? ORDER BY v.name`,
      [f.SOURCE_PUBLIC]
    );
    expect(rows).toEqual([
      { name: 'F공원', sport: '배드민턴', status: 'approved', submitted_by: null, sports: ['농구', '배드민턴'] },
      { name: 'G 축구장', sport: '축구', status: 'approved', submitted_by: null, sports: ['축구', '풋살'] },
    ]);

    // 관리자가 승인을 바꾼 뒤 다시 가져와도 승인 상태는 그대로, 이름은 새 값
    await db.dbRun("UPDATE venues SET status = 'rejected' WHERE name = 'G 축구장'");
    const renamed = venues.map((v) => (v.name === 'G 축구장' ? { ...v, name: 'G 축구장(새 이름)' } : v));
    const second = await f.applyVenues(db.pool, renamed);
    expect(second).toMatchObject({ inserted: 0, updated: 2, sportLinksAdded: 0 });
    const g = await db.dbGet("SELECT name, status FROM venues WHERE source = ? AND name LIKE 'G%'", [f.SOURCE_PUBLIC]);
    expect(g).toEqual({ name: 'G 축구장(새 이름)', status: 'rejected' });
    expect((await db.dbGet('SELECT COUNT(*) AS cnt FROM venues WHERE source = ?', [f.SOURCE_PUBLIC])).cnt).toBe(2);
  });

  test('중간에 실패하면 하나도 넣지 않는다', async () => {
    const before = (await db.dbGet('SELECT COUNT(*) AS cnt FROM venues')).cnt;
    const ok = { source: 'test', source_id: 'ok-1', name: 'H', sport: '축구', sports: ['축구'], address: 'H', lat: 37.5, lng: 127, phone: null, description: null };
    const bad = { ...ok, source_id: 'bad-1', sports: ['없는종목'] };
    await expect(f.applyVenues(db.pool, [ok, bad])).rejects.toThrow();
    expect((await db.dbGet('SELECT COUNT(*) AS cnt FROM venues')).cnt).toBe(before);
  });
});
