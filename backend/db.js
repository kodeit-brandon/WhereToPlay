/**
 * PostgreSQL 연결과 async/await 헬퍼
 *
 * server.js 와 routes/*.js 가 같은 연결 풀을 나눠 쓰도록 한곳에 모았다.
 * createDb(DATABASE_URL) → { pool, dbGet, dbAll, dbRun, dbTransaction, close }
 *
 * SQLite 시절 코드를 그대로 쓰도록 맞춘 점:
 *  - SQL 의 자리표시자는 `?` 로 쓴다. 보내기 직전에 PostgreSQL 형식(`$1, $2 ...`)으로 바꾼다.
 *    (작은따옴표 문자열·큰따옴표 이름·주석 안의 `?` 는 바꾸지 않는다)
 *  - dbRun 은 { lastID, changes } 를 돌려준다. INSERT 에 RETURNING 이 없으면 `RETURNING id` 를 붙인다.
 *  - COUNT·SUM 결과(bigint)는 숫자로, 시각(timestamp)은 'YYYY-MM-DD HH:MM:SS' 문자열로, 날짜(date)는
 *    'YYYY-MM-DD' 문자열로 받는다. API 응답 모양이 SQLite 때와 같다.
 *  - 연결의 시간대를 이 Node 프로세스의 시간대로 맞춘다. 그래서 SQL 의 LOCALTIMESTAMP 와
 *    JS 의 new Date() 현지 시각이 같은 기준이다 (SQLite 의 datetime('now', 'localtime') 과 같은 동작).
 */
const { Pool, types } = require('pg');

types.setTypeParser(20, (v) => (v === null ? null : Number.parseInt(v, 10))); // int8 (COUNT, SUM)
types.setTypeParser(1700, (v) => (v === null ? null : Number.parseFloat(v))); // numeric
types.setTypeParser(1114, (v) => v); // timestamp without time zone → 문자열 그대로
types.setTypeParser(1082, (v) => v); // date → 문자열 그대로

/**
 * `?` 자리표시자를 `$1, $2 ...` 로 바꾼다.
 * 작은따옴표 문자열('...', '' 이스케이프 포함), 큰따옴표 이름, `--` 한 줄 주석, `/* *\/` 주석 안은 건너뛴다.
 */
function toPgPlaceholders(sql) {
  let out = '';
  let n = 0;
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === c) {
          if (sql[j + 1] === c) j += 2; // '' 또는 "" 이스케이프
          else break;
        } else j += 1;
      }
      out += sql.slice(i, j + 1);
      i = j + 1;
    } else if (c === '-' && next === '-') {
      const j = sql.indexOf('\n', i);
      const end = j === -1 ? sql.length : j;
      out += sql.slice(i, end);
      i = end;
    } else if (c === '/' && next === '*') {
      const j = sql.indexOf('*/', i + 2);
      const end = j === -1 ? sql.length : j + 2;
      out += sql.slice(i, end);
      i = end;
    } else if (c === '?') {
      n += 1;
      out += `$${n}`;
      i += 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/** INSERT 문이고 RETURNING 이 없으면 새 행의 id 를 돌려받도록 붙인다
 *  (id 칸이 없는 표(예: venue_sports)에 넣을 때는 SQL 에 RETURNING 을 직접 적는다) */
function withReturningId(sql) {
  if (!/^\s*INSERT\s/i.test(sql) || /\bRETURNING\b/i.test(sql)) return sql;
  return `${sql.replace(/[\s;]+$/, '')} RETURNING id`;
}

/** UNIQUE·CHECK·NOT NULL·외래키 같은 제약 위반인지 (PostgreSQL 오류 코드 23xxx) */
function isConstraintError(err) {
  return typeof err?.code === 'string' && err.code.startsWith('23');
}

/** 이 Node 프로세스의 시간대 이름 (예: Asia/Seoul). 알 수 없으면 UTC */
function localTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function createDb(connectionString, { max = 10 } = {}) {
  if (!connectionString) {
    console.error('❌ DATABASE_URL 이 없습니다. backend/.env 에 PostgreSQL 주소를 넣어 주세요 (backend/.env.example 참고).');
    process.exit(1);
  }
  const pool = new Pool({ connectionString, max, options: `-c TimeZone=${localTimeZone()}` });
  // 쉬고 있는 연결이 끊겨도 서버 전체가 죽지 않게 한다 (다음 요청에서 새 연결을 만든다)
  pool.on('error', (err) => console.error('PostgreSQL 연결 오류:', err.message));

  const query = (runner, sql, params = []) => runner.query(toPgPlaceholders(sql), params);

  const dbGet = async (sql, params = []) => (await query(pool, sql, params)).rows[0];
  const dbAll = async (sql, params = []) => (await query(pool, sql, params)).rows;
  const dbRun = async (sql, params = []) => {
    const result = await query(pool, withReturningId(sql), params);
    return { lastID: result.rows[0]?.id, changes: result.rowCount };
  };

  /**
   * 여러 SQL을 하나의 트랜잭션으로 실행한다.
   * steps: [{ sql, params?, mustChange? }]  — mustChange 인 문장이 0행이면 전체 ROLLBACK 후 TX_CONFLICT 에러
   * 반환: [{ changes, lastID }] (steps 순서)
   */
  async function dbTransaction(steps) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const results = [];
      for (let i = 0; i < steps.length; i += 1) {
        const { sql, params = [], mustChange = false } = steps[i];
        // eslint-disable-next-line no-await-in-loop
        const result = await query(client, withReturningId(sql), params);
        if (mustChange && result.rowCount === 0) {
          throw Object.assign(new Error('TX_CONFLICT'), { code: 'TX_CONFLICT', step: i });
        }
        results[i] = { changes: result.rowCount, lastID: result.rows[0]?.id };
      }
      await client.query('COMMIT');
      return results;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const close = () => pool.end();

  return { pool, dbGet, dbAll, dbRun, dbTransaction, close };
}

module.exports = createDb;
module.exports.toPgPlaceholders = toPgPlaceholders;
module.exports.isConstraintError = isConstraintError;
module.exports.localTimeZone = localTimeZone;
