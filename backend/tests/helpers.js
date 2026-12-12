/**
 * 백엔드 테스트 공통 도우미
 *
 * - 테스트 파일마다 임시 폴더에 새 SQLite DB를 만들고 `setup_db.js` 샘플 데이터를 넣는다.
 *   (개발용 wheretoplay.db 는 건드리지 않는다)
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
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const jwt = require('jsonwebtoken');

const TEST_JWT_SECRET = 'test-only-secret';

const USERS = {
  minsu: 1,
  jiyoung: 2,
  hyunwoo: 3,
  seoyeon: 4,
  donghyun: 5,
  yuna: 6,
  admin: 7,
};

/** 임시 DB를 만들고 server.js 를 불러온다. 반환: { app, server, db, dbGet, dbRun, close }
 *  (server 는 포트를 열지 않은 상태 — 소켓 테스트에서만 직접 listen 한다) */
function loadTestServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wtp-test-'));
  const dbPath = path.join(dir, 'test.db');

  execFileSync(process.execPath, [path.join(__dirname, '..', 'setup_db.js')], {
    env: { ...process.env, DB_PATH: dbPath },
    stdio: 'ignore',
  });

  process.env.DB_PATH = dbPath;
  process.env.DOTENV_CONFIG_QUIET = 'true'; // dotenv 안내 로그 끄기
  process.env.JWT_SECRET = TEST_JWT_SECRET;

  let mod;
  jest.isolateModules(() => {
    mod = require('../server');
  });
  const { app, server, db } = mod;

  const dbGet = (sql, params = []) =>
    new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));
  const dbRun = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.run(sql, params, function onRun(err) {
        if (err) reject(err);
        else resolve({ changes: this.changes });
      })
    );

  const close = () =>
    new Promise((resolve) => {
      db.close(() => {
        fs.rmSync(dir, { recursive: true, force: true });
        resolve();
      });
    });

  return { app, server, db, dbGet, dbRun, close };
}

/** 해당 사용자로 로그인한 것과 같은 Authorization 헤더 값 */
function authHeader(userId) {
  const token = jwt.sign({ userId, email: `user${userId}@test.com`, nickname: `user${userId}` }, TEST_JWT_SECRET, {
    expiresIn: '1h',
  });
  return `Bearer ${token}`;
}

module.exports = { loadTestServer, authHeader, USERS };
