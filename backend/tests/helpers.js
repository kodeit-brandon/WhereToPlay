/**
 * 백엔드 테스트 공통 도우미
 *
 * - 테스트 파일마다 PostgreSQL 에 임시 DB(wtp_test_...)를 새로 만들고 `setup_db.js` 샘플 데이터를 넣는다.
 *   끝나면 그 DB를 지운다. (개발용 DB는 건드리지 않는다)
 * - 접속할 PostgreSQL 서버는 TEST_DATABASE_URL → backend/.env 의 DATABASE_URL → postgres://localhost:5432/postgres
 *   순서로 정한다. 주소의 DB 이름은 쓰지 않고 서버(호스트·포트·사용자)만 쓴다.
 *   그 사용자에게 DB를 만들고 지울 권한(CREATEDB)이 있어야 한다.
 * - server.js 를 require 해서 app 만 쓴다. 포트는 열지 않는다.
 * - 로그인 API를 매번 거치지 않도록 같은 비밀키로 JWT를 직접 만든다.
 *
 * 샘플 데이터 요약 (setup_db.js 기준):
 *   사용자 1 민수, 2 지영, 3 현우, 4 서연, 5 동현, 6 유나, 7 관리자(is_admin)
 *   동호회 1 잠실 셔틀콕즈: 회장 민수(1), 부회장 현우(3), 총무 서연(4, 일정 권한만),
 *                           일반 회원 유나(6), 가입 대기 지영(2), 정원 30
 *   동호회 3 올팍 테니스 클럽: 회장 현우(3), 가입 대기 유나(6)
 *   동호회 4 반포 3on3: 모집 마감(closed)
 */
const path = require('path');
const { execFileSync } = require('child_process');
const jwt = require('jsonwebtoken');
const { Client } = require('pg');

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const TEST_JWT_SECRET = 'test-only-secret';
const BASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || 'postgres://localhost:5432/postgres';

const USERS = {
  minsu: 1,
  jiyoung: 2,
  hyunwoo: 3,
  seoyeon: 4,
  donghyun: 5,
  yuna: 6,
  admin: 7,
};

/** 같은 서버의 다른 DB 주소 */
function urlForDatabase(dbName) {
  const url = new URL(BASE_URL);
  url.pathname = `/${dbName}`;
  return url.toString();
}

async function dropDatabase(dbName) {
  const admin = new Client({ connectionString: urlForDatabase('postgres') });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  } finally {
    await admin.end();
  }
}

/** 임시 DB를 만들고 server.js 를 불러온다. 반환: { app, server, db, dbGet, dbAll, dbRun, close }
 *  (server 는 포트를 열지 않은 상태 — 소켓 테스트에서만 직접 listen 한다) */
function loadTestServer() {
  const dbName = `wtp_test_${process.pid}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const databaseUrl = urlForDatabase(dbName);

  try {
    execFileSync(process.execPath, [path.join(__dirname, '..', 'setup_db.js')], {
      env: { ...process.env, DATABASE_URL: databaseUrl, SETUP_DB_QUIET: 'true' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
  } catch (err) {
    throw new Error(
      `테스트 DB를 만들지 못했습니다. PostgreSQL 이 실행 중인지, TEST_DATABASE_URL/DATABASE_URL 이 맞는지 확인하세요.\n${err.stderr || err.message}`
    );
  }

  process.env.DATABASE_URL = databaseUrl;
  process.env.DOTENV_CONFIG_QUIET = 'true'; // dotenv 안내 로그 끄기
  process.env.JWT_SECRET = TEST_JWT_SECRET;

  let mod;
  jest.isolateModules(() => {
    mod = require('../server');
  });
  const { app, server, db } = mod;
  const { dbGet, dbAll, dbRun } = db;

  const close = async () => {
    await db.close();
    await dropDatabase(dbName);
  };

  return { app, server, db, dbGet, dbAll, dbRun, close };
}

/** 해당 사용자로 로그인한 것과 같은 Authorization 헤더 값 */
function authHeader(userId) {
  const token = jwt.sign({ userId, email: `user${userId}@test.com`, nickname: `user${userId}` }, TEST_JWT_SECRET, {
    expiresIn: '1h',
  });
  return `Bearer ${token}`;
}

module.exports = { loadTestServer, authHeader, USERS };
