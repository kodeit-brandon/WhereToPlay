/**
 * DB 마이그레이션 실행: npm run db:migrate
 *  - backend/.env 의 DATABASE_URL 에 연결해 backend/migrations/*.sql 중 아직 적용하지 않은 것을 적용한다.
 *  - 데이터는 지우지 않는다. (처음부터 샘플 데이터로 다시 만들려면 npm run setup-db)
 */
require('dotenv').config({ quiet: true });
const { Pool } = require('pg');
const { migrate } = require('./lib/migrate');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const applied = await migrate(pool, { log: console.log });
    if (applied.length === 0) console.log('✅ 적용할 마이그레이션이 없습니다 (최신 상태).');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('❌ 마이그레이션 실패:', err.message);
  process.exit(1);
});
