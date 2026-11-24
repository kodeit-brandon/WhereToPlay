/**
 * 마이그레이션: 커스텀 운영진 직책(club_roles) 도입 (2026-11-19)
 *
 * 실행: node migrate_club_roles.js        (서버를 끄고 실행하세요)
 *  1) backups/wheretoplay.YYYYMMDD-HHMMSS.db 로 현재 DB를 먼저 백업한다.
 *  2) club_roles 테이블을 만들고, 모든 기존 동호회에 기본 직책을 만든다.
 *       부회장: 일정·회원·정보 관리 모두 ON / 총무: 일정 관리만 ON
 *  3) club_members 를 새 스키마로 다시 만든다 (SQLite 는 CHECK 제약을 ALTER 할 수 없음).
 *       role 'owner'     → 'admin'  (회장)
 *       role 'manager'   → 'member' + 부회장 직책
 *       role 'treasurer' → 'member' + 총무 직책
 *       role 'member'    → 'member' (직책 없음)
 *     승인(approved)되지 않은 행에는 직책을 붙이지 않는다.
 *  4) clubs.owner_id 와 회장(role='admin') 행이 어긋난 곳이 있으면 owner_id 기준으로 맞춘다.
 *
 * 이미 마이그레이션된 DB 에서 다시 실행하면 아무것도 바꾸지 않고 끝난다.
 */
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'wheretoplay.db');
const BACKUP_DIR = path.join(path.dirname(DB_PATH), 'backups');

const pad2 = (n) => String(n).padStart(2, '0');
function timestamp() {
  const d = new Date();
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

const MIGRATION_SQL = `
CREATE TABLE club_roles (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id              INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  name                 TEXT    NOT NULL,
  can_manage_schedules INTEGER NOT NULL DEFAULT 0 CHECK (can_manage_schedules IN (0, 1)),
  can_manage_members   INTEGER NOT NULL DEFAULT 0 CHECK (can_manage_members IN (0, 1)),
  can_manage_club      INTEGER NOT NULL DEFAULT 0 CHECK (can_manage_club IN (0, 1)),
  sort_order           INTEGER NOT NULL DEFAULT 0,
  created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (club_id, name)
);
CREATE INDEX idx_club_roles_club ON club_roles(club_id, sort_order);

INSERT INTO club_roles (club_id, name, can_manage_schedules, can_manage_members, can_manage_club, sort_order)
  SELECT id, '부회장', 1, 1, 1, 10 FROM clubs;
INSERT INTO club_roles (club_id, name, can_manage_schedules, can_manage_members, can_manage_club, sort_order)
  SELECT id, '총무', 1, 0, 0, 20 FROM clubs;

CREATE TABLE club_members_new (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id        INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role           TEXT    NOT NULL DEFAULT 'member'
                 CHECK (role IN ('member', 'admin')),
  custom_role_id INTEGER REFERENCES club_roles(id) ON DELETE SET NULL,
  status         TEXT    NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'approved', 'rejected', 'left')),
  joined_at      DATETIME,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (role = 'member' OR custom_role_id IS NULL),
  UNIQUE (club_id, user_id)
);

INSERT INTO club_members_new (id, club_id, user_id, role, custom_role_id, status, joined_at, created_at)
  SELECT m.id, m.club_id, m.user_id,
         CASE WHEN m.role = 'owner' THEN 'admin' ELSE 'member' END,
         CASE
           WHEN m.status <> 'approved' THEN NULL
           WHEN m.role = 'manager'   THEN (SELECT r.id FROM club_roles r WHERE r.club_id = m.club_id AND r.name = '부회장')
           WHEN m.role = 'treasurer' THEN (SELECT r.id FROM club_roles r WHERE r.club_id = m.club_id AND r.name = '총무')
         END,
         m.status, m.joined_at, m.created_at
  FROM club_members m;

DROP TABLE club_members;
ALTER TABLE club_members_new RENAME TO club_members;
CREATE INDEX idx_club_members_user ON club_members(user_id);
CREATE INDEX idx_club_members_custom_role ON club_members(custom_role_id);

-- 회장은 clubs.owner_id 기준으로 한 명만
UPDATE club_members SET role = 'member'
  WHERE role = 'admin' AND user_id <> (SELECT owner_id FROM clubs c WHERE c.id = club_members.club_id);
UPDATE club_members SET role = 'admin', custom_role_id = NULL, status = 'approved',
       joined_at = COALESCE(joined_at, CURRENT_TIMESTAMP)
  WHERE user_id = (SELECT owner_id FROM clubs c WHERE c.id = club_members.club_id);
INSERT INTO club_members (club_id, user_id, role, status, joined_at)
  SELECT c.id, c.owner_id, 'admin', 'approved', CURRENT_TIMESTAMP FROM clubs c
  WHERE NOT EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = c.id AND m.user_id = c.owner_id);
`;

const db = new sqlite3.Database(DB_PATH, sqlite3.OPEN_READWRITE, (err) => {
  if (err) {
    console.error(`❌ DB 연결 실패 (${DB_PATH}): ${err.message}`);
    process.exit(1);
  }
});
const get = (sql) => new Promise((res, rej) => db.get(sql, (e, r) => (e ? rej(e) : res(r))));
const all = (sql) => new Promise((res, rej) => db.all(sql, (e, r) => (e ? rej(e) : res(r))));
const exec = (sql) => new Promise((res, rej) => db.exec(sql, (e) => (e ? rej(e) : res())));

async function main() {
  const hasRoles = await get("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'club_roles'");
  if (hasRoles) {
    console.log('ℹ️  이미 마이그레이션된 DB입니다 (club_roles 존재). 변경 없이 종료합니다.');
    return;
  }

  // 1) 백업 — 쓰기 전에 WAL 내용까지 반영된 일관된 사본을 만든다
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const backupPath = path.join(BACKUP_DIR, `wheretoplay.${timestamp()}.db`);
  await exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
  console.log(`💾 백업 완료: ${backupPath}`);

  const before = await all('SELECT role, COUNT(*) AS cnt FROM club_members GROUP BY role ORDER BY role');

  // 2~4) 테이블 재생성은 FK 를 끄고 하나의 트랜잭션으로
  await exec('PRAGMA foreign_keys = OFF;');
  try {
    await exec(`BEGIN IMMEDIATE; ${MIGRATION_SQL}`);
    const fkErrors = await all('PRAGMA foreign_key_check;');
    if (fkErrors.length) throw new Error(`외래키 검사 실패: ${JSON.stringify(fkErrors.slice(0, 5))}`);
    await exec('COMMIT;');
  } catch (err) {
    await exec('ROLLBACK;').catch(() => {});
    throw err;
  } finally {
    await exec('PRAGMA foreign_keys = ON;');
  }

  const after = await all(
    `SELECT m.role, r.name AS custom_role, COUNT(*) AS cnt
     FROM club_members m LEFT JOIN club_roles r ON r.id = m.custom_role_id
     GROUP BY m.role, r.name ORDER BY m.role, r.name`
  );
  const roles = await get('SELECT COUNT(*) AS cnt FROM club_roles');
  console.log('✅ 마이그레이션 완료');
  console.log('이전 role 분포:');
  console.table(before);
  console.log('이후 role / 직책 분포:');
  console.table(after);
  console.log(`🏷️  생성된 기본 직책: ${roles.cnt}개 (동호회마다 부회장·총무)`);
}

main()
  .catch((err) => {
    console.error('❌ 마이그레이션 실패 (변경 사항은 롤백되었습니다):', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
