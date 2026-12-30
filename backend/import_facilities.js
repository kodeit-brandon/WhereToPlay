/**
 * 공공 데이터 체육시설 CSV 를 장소(venues)로 가져오기
 *
 *   npm run import:facilities -- <CSV 파일 경로>            # 세기만 한다 (DB 를 바꾸지 않음)
 *   npm run import:facilities -- <CSV 파일 경로> --apply    # backend/.env 의 DATABASE_URL DB 에 넣는다
 *
 * - 파일 종류(전국공공시설개방정보 / 등록체육시설업)와 인코딩(UTF-8 / CP949)은 알아서 알아낸다.
 * - 같은 파일을 다시 넣어도 장소가 두 번 생기지 않는다 (venues.source + source_id).
 * - 어떤 시설을 어떤 종목으로 볼지는 lib/facilityImport.js 의 표에서 정한다.
 * - 원본 CSV 는 저장소에 넣지 않는다. 받는 곳은 backend/README.md 참고.
 */
require('dotenv').config({ quiet: true });
const fs = require('fs');
const { Pool } = require('pg');
const { pendingMigrations } = require('./lib/migrate');
const f = require('./lib/facilityImport');

// DB 없이 셀 때 쓰는 종목 순서 (setup_db.js 샘플과 같다)
const DEFAULT_SPORT_ORDER = ['배드민턴', '풋살', '축구', '농구', '테니스', '배구', '야구', '탁구', '달리기', '클라이밍', '기타'];

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) {
    console.error('사용법: npm run import:facilities -- <CSV 파일 경로> [--apply]');
    process.exit(1);
  }
  const { text, encoding } = f.decodeBuffer(fs.readFileSync(file));
  const { header, records } = f.parseCsv(text);
  const format = f.detectFormat(header);
  if (!format) {
    console.error('❌ 알 수 없는 파일이에요. 전국공공시설개방정보 또는 등록체육시설업 CSV 인지 확인해 주세요.');
    process.exit(1);
  }

  const pool = apply ? new Pool({ connectionString: process.env.DATABASE_URL }) : null;
  try {
    let sportOrder = DEFAULT_SPORT_ORDER;
    if (pool) {
      const pending = await pendingMigrations(pool);
      if (pending.length) throw new Error(`적용하지 않은 마이그레이션이 있어요: ${pending.join(', ')} (npm run db:migrate)`);
      sportOrder = (await pool.query('SELECT name FROM sports ORDER BY sort_order, id')).rows.map((r) => r.name);
    }
    const build = format === 'public' ? f.buildPublicVenues : f.buildBizVenues;
    const { venues, stats } = build(records, sportOrder);
    f.formatStats({ format, encoding, stats, venues }).forEach((l) => console.log(l));

    if (!pool) {
      console.log('\n(세기만 했어요. DB 에 넣으려면 --apply 를 붙여 다시 실행하세요)');
      return;
    }
    const missing = [...new Set(venues.flatMap((v) => v.sports))].filter((s) => !sportOrder.includes(s));
    if (missing.length) throw new Error(`DB 에 없는 종목이에요: ${missing.join(', ')} (관리자 화면에서 종목을 먼저 추가하세요)`);
    const r = await f.applyVenues(pool, venues);
    console.log(`\n✅ DB 에 넣었어요: 새 장소 ${r.inserted}곳, 이미 있던 장소 갱신 ${r.updated}곳, 추가 종목 연결 ${r.sportLinksAdded}개`);
  } finally {
    if (pool) await pool.end();
  }
}

main().catch((err) => {
  console.error('❌', err.message);
  process.exit(1);
});
