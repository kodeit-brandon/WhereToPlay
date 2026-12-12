/**
 * SQLite 연결과 async/await 헬퍼
 *
 * server.js 와 routes/*.js 가 같은 DB 연결을 나눠 쓰도록 한곳에 모았다.
 * createDb(DB_PATH) → { db, dbGet, dbAll, dbRun, dbTransaction }
 */
const sqlite3 = require('sqlite3').verbose();

function createDb(DB_PATH) {
  const db = new sqlite3.Database(DB_PATH, sqlite3.OPEN_READWRITE, (err) => {
    if (err) {
      console.error(`❌ DB 연결 실패 (${DB_PATH}): ${err.message}`);
      console.error('   먼저 `node setup_db.js` 를 실행해 DB를 생성하세요.');
      process.exit(1);
    }
  });
  db.run('PRAGMA foreign_keys = ON');
  // 직책 시스템(club_roles) 마이그레이션이 안 된 DB로 띄우면 모든 동호회 API가 실패하므로 미리 알려준다
  db.get("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'club_roles'", (err, row) => {
    if (!err && !row) {
      console.error('❌ club_roles 테이블이 없습니다. `node migrate_club_roles.js` 로 기존 DB를 마이그레이션하세요.');
      process.exit(1);
    }
  });

  // sqlite3 콜백 API를 async/await 로 쓰기 위한 헬퍼
  const dbGet = (sql, params = []) =>
    new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));
  const dbAll = (sql, params = []) =>
    new Promise((resolve, reject) => db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));
  const dbRun = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.run(sql, params, function onRun(err) {
        if (err) reject(err);
        else resolve({ lastID: this.lastID, changes: this.changes });
      })
    );

  /**
   * 여러 SQL을 하나의 트랜잭션으로 실행한다.
   * db.serialize 안에서 BEGIN ~ 모든 문장을 한 번에 큐에 넣어 다른 요청의 쿼리가 중간에 끼어들지 않게 한다.
   * steps: [{ sql, params?, mustChange? }]  — mustChange 인 문장이 0행이면 전체 ROLLBACK 후 TX_CONFLICT 에러
   */
  function dbTransaction(steps) {
    return new Promise((resolve, reject) => {
      let failure = null;
      const results = [];
      db.serialize(() => {
        db.run('BEGIN IMMEDIATE', (err) => {
          if (err) failure = failure || err;
        });
        steps.forEach(({ sql, params = [], mustChange = false }, i) => {
          db.run(sql, params, function onStep(err) {
            if (failure) return;
            if (err) failure = err;
            else if (mustChange && this.changes === 0) failure = Object.assign(new Error('TX_CONFLICT'), { code: 'TX_CONFLICT', step: i });
            else results[i] = { changes: this.changes, lastID: this.lastID };
          });
        });
        db.run('SELECT 1', () => {
          if (failure) {
            db.run('ROLLBACK', () => reject(failure));
          } else {
            db.run('COMMIT', (err) => (err ? db.run('ROLLBACK', () => reject(err)) : resolve(results)));
          }
        });
      });
    });
  }

  return { db, dbGet, dbAll, dbRun, dbTransaction };
}

module.exports = createDb;
