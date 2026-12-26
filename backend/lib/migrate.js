/**
 * DB 마이그레이션 (backend/migrations/*.sql 을 이름 순서대로 한 번씩 적용)
 *
 * - 적용한 파일 이름은 schema_migrations 표에 남는다. 이미 적용한 파일은 건너뛴다.
 * - 파일 하나는 트랜잭션 하나로 실행한다. 중간에 실패하면 그 파일은 통째로 되돌아간다.
 * - 이미 적용한 파일은 고치지 말고, 바꿀 내용은 새 번호의 파일로 더한다 (예: 003_xxx.sql).
 *
 * 사용 예)
 *   const { migrate } = require('./lib/migrate');
 *   await migrate(pool);
 */
const fs = require('fs');
const path = require('path');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

function migrationFiles() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();
}

async function ensureTable(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name       TEXT PRIMARY KEY,
    applied_at TIMESTAMP(0) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')
  )`);
}

/** 아직 적용하지 않은 마이그레이션 파일 이름 목록 */
async function pendingMigrations(pool) {
  const exists = await pool.query("SELECT to_regclass('schema_migrations') AS t");
  const applied = new Set();
  if (exists.rows[0].t) {
    const { rows } = await pool.query('SELECT name FROM schema_migrations');
    rows.forEach((r) => applied.add(r.name));
  }
  return migrationFiles().filter((f) => !applied.has(f));
}

/** 남은 마이그레이션을 모두 적용하고, 적용한 파일 이름 목록을 돌려준다 */
async function migrate(pool, { log = () => {} } = {}) {
  await ensureTable(pool);
  const pending = await pendingMigrations(pool);
  for (const name of pending) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8');
    // eslint-disable-next-line no-await-in-loop
    const client = await pool.connect();
    try {
      /* eslint-disable no-await-in-loop */
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
      await client.query('COMMIT');
      /* eslint-enable no-await-in-loop */
      log(`✅ 마이그레이션 적용: ${name}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      err.message = `${name}: ${err.message}`;
      throw err;
    } finally {
      client.release();
    }
  }
  return pending;
}

module.exports = { migrate, pendingMigrations, migrationFiles };
