/**
 * WhereToPlay 개발용 DB 초기화 스크립트 (PostgreSQL)
 *
 * 실행: npm run setup-db   (= node setup_db.js)
 *  - backend/.env 의 DATABASE_URL 이 가리키는 DB가 없으면 먼저 만든다.
 *  - 우리 앱의 테이블을 모두 지우고(DROP), migrations/*.sql 로 다시 만든 뒤 테스트용 더미 데이터를 넣는다.
 *  - 실행할 때마다 데이터가 초기화되므로 개발·테스트 DB에서만 쓴다.
 *    (데이터를 지우지 않고 테이블 변경만 적용하려면 npm run db:migrate)
 */
require('dotenv').config({ quiet: true });
const { Client, Pool } = require('pg');
const bcrypt = require('bcrypt');
const { migrate } = require('./lib/migrate');

// 더미 사용자 공통 비밀번호 (개발/테스트 전용)
const DUMMY_PASSWORD = 'password123';
const DUMMY_HASH = bcrypt.hashSync(DUMMY_PASSWORD, 10);

const DATABASE_URL = process.env.DATABASE_URL;
const QUIET = process.env.SETUP_DB_QUIET === 'true';
const log = (...args) => {
  if (!QUIET) console.log(...args);
};

// 앱이 쓰는 테이블 (지울 때 순서는 CASCADE 로 처리)
const TABLES = [
  'messages', 'chat_rooms', 'ledgers', 'schedule_guests', 'rsvps', 'schedules', 'schedule_repeats', 'club_members', 'club_roles',
  'clubs', 'venue_sports', 'venues', 'sports', 'users', 'schema_migrations',
];
// 마이그레이션이 만드는 함수 (표를 지워도 남으므로 따로 지운다)
const FUNCTIONS = ['venues_sync_main_sport()'];

// 더미 데이터 (서울 지역 좌표)
// 더미 사용자 6명 + 최고 관리자(admin@test.com)의 비밀번호는 모두 DUMMY_PASSWORD(password123) 입니다.
const SEED = `
INSERT INTO users (email, password_hash, nickname, phone, bio, is_admin) VALUES
  ('minsu@test.com',   '${DUMMY_HASH}', '민수',   '010-1111-1111', '주말 배드민턴 좋아해요', 0),
  ('jiyoung@test.com', '${DUMMY_HASH}', '지영',   '010-2222-2222', '풋살 3년차', 0),
  ('hyunwoo@test.com', '${DUMMY_HASH}', '현우',   '010-3333-3333', '테니스 입문자', 0),
  ('seoyeon@test.com', '${DUMMY_HASH}', '서연',   '010-4444-4444', '총무 경력 있음', 0),
  ('donghyun@test.com','${DUMMY_HASH}', '동현',   '010-5555-5555', '농구는 사랑입니다', 0),
  ('yuna@test.com',    '${DUMMY_HASH}', '유나',   '010-6666-6666', NULL, 0),
  -- 최고 관리자 (백오피스 /admin 접근 가능)
  ('admin@test.com',   '${DUMMY_HASH}', '관리자', NULL, NULL, 1);

INSERT INTO sports (name, icon, sort_order) VALUES
  ('배드민턴', '🏸', 10), ('풋살', '⚽', 20), ('축구', '⚽', 30), ('농구', '🏀', 40),
  ('테니스', '🎾', 50), ('배구', '🏐', 60), ('야구', '⚾', 70), ('탁구', '🏓', 80),
  ('달리기', '🏃', 90), ('클라이밍', '🧗', 100), ('기타', '🎲', 110);

INSERT INTO venues (name, sport, address, lat, lng, phone, description, status) VALUES
  ('잠실 배드민턴 체육관', '배드민턴', '서울 송파구 올림픽로 25',      37.5154, 127.0730, '02-111-1111', '코트 8면, 샤워실 완비', 'approved'),
  ('성수 루프탑 풋살장',   '풋살',     '서울 성동구 성수이로 100',     37.5445, 127.0557, '02-222-2222', '야간 조명, 인조잔디', 'approved'),
  ('올림픽공원 테니스장',  '테니스',   '서울 송파구 올림픽로 424',     37.5206, 127.1215, '02-333-3333', '하드코트 16면', 'approved'),
  ('반포 한강 농구장',     '농구',     '서울 서초구 신반포로11길 40',  37.5106, 126.9960, NULL,          '야외 코트, 무료', 'approved'),
  ('마포 구민 체육센터',   '배드민턴', '서울 마포구 월드컵로 235',     37.5636, 126.9087, '02-555-5555', '평일 저녁 대관 가능', 'approved'),
  ('강남 실내 풋살파크',   '풋살',     '서울 강남구 테헤란로 152',     37.5000, 127.0365, '02-666-6666', '실내 2면', 'approved');

-- 한 장소에 여러 종목: 대표 종목(venues.sport)은 트리거가 venue_sports 에 넣는다. 추가 종목만 따로 넣는다.
INSERT INTO venue_sports (venue_id, sport) VALUES (5, '탁구');

INSERT INTO clubs (venue_id, owner_id, name, description, is_public, recruit_status, max_members, monthly_fee, skill_level, activity_time, created_at) VALUES
  (1, 1, '잠실 셔틀콕즈',      '초보~중수 환영! 매주 토요일 오전',    1, 'recruiting',   30, 20000, '초보~중수',      '매주 토 09:00~12:00',    '2026-09-01 10:00:00'),
  (2, 2, '성수 FC',            '퇴근 후 풋살 한 판',                 1, 'closing_soon', 16, 30000, '중수 이상',      '매주 수 20:00~22:00',    '2026-08-15 19:00:00'),
  (3, 3, '올팍 테니스 클럽',   '레슨 병행 테니스 모임',              0, 'recruiting',   12, 50000, 'NTRP 2.5~3.5',   '매주 일 10:00~12:00',    '2026-07-01 09:00:00'),
  (4, 5, '반포 3on3',          '한강 보며 농구',                     1, 'closed',       10, 0,     '중수~고수',      '매주 토 16:00~19:00',    '2026-06-01 18:00:00'),
  (1, 4, '잠실 새벽콕',        '출근 전 한 게임! 새벽 운동 모임',     1, 'recruiting',   20, 15000, 'C조 이상',       '평일 06:00~08:00',       '2026-11-10 07:00:00'),
  (2, 6, '성수 직장인 풋살회', '풋살 처음이어도 괜찮아요',           1, 'recruiting',   20, 25000, '입문~초보',      '매주 금 19:30~21:30',    '2026-11-12 20:00:00'),
  (5, 1, '마포 배드민턴 클럽', '전 급수 환영, 레슨 연계 가능',        1, 'closing_soon', 40, 30000, '전 급수',        '매주 화·목 19:00~22:00', '2026-05-01 19:00:00'),
  (6, 2, '강남 퇴근FC',        '역삼·선릉 직장인 실내 풋살',         1, 'recruiting',   18, 35000, '초보~중수',      '매주 화 20:00~22:00',    '2026-11-15 20:00:00');

INSERT INTO club_members (club_id, user_id, role, status, joined_at) VALUES
  (1, 1, 'admin',     'approved', '2026-09-01 10:00:00'),
  (1, 4, 'member',    'approved', '2026-09-02 10:00:00'),
  (1, 3, 'member',    'approved', '2026-09-05 10:00:00'),
  (1, 6, 'member',    'approved', '2026-10-01 10:00:00'),
  (1, 2, 'member',    'pending',  NULL),
  (2, 2, 'admin',     'approved', '2026-08-15 19:00:00'),
  (2, 1, 'member',    'approved', '2026-08-20 19:00:00'),
  (2, 5, 'member',    'approved', '2026-08-21 19:00:00'),
  (3, 3, 'admin',     'approved', '2026-07-01 09:00:00'),
  (3, 6, 'member',    'pending',  NULL),
  (4, 5, 'admin',     'approved', '2026-06-01 18:00:00'),
  (4, 2, 'member',    'approved', '2026-06-10 18:00:00'),
  (5, 4, 'admin',     'approved', '2026-11-10 07:00:00'),
  (5, 1, 'member',    'approved', '2026-11-11 07:00:00'),
  (6, 6, 'admin',     'approved', '2026-11-12 20:00:00'),
  (7, 1, 'admin',     'approved', '2026-05-01 19:00:00'),
  (7, 3, 'member',    'approved', '2026-05-10 19:00:00'),
  (7, 4, 'member',    'approved', '2026-06-01 19:00:00'),
  (8, 2, 'admin',     'approved', '2026-11-15 20:00:00'),
  (8, 5, 'member',    'approved', '2026-11-16 20:00:00');

-- 기본 직책: 모든 동호회에 부회장(전체 관리)·총무(일정 관리)
INSERT INTO club_roles (club_id, name, can_manage_schedules, can_manage_members, can_manage_club, sort_order)
  SELECT id, '부회장', 1, 1, 1, 10 FROM clubs;
INSERT INTO club_roles (club_id, name, can_manage_schedules, can_manage_members, can_manage_club, sort_order)
  SELECT id, '총무', 1, 0, 0, 20 FROM clubs;

-- 직책 부여: 현우(잠실 셔틀콕즈)·동현(성수 FC) = 부회장, 서연(잠실 셔틀콕즈) = 총무
UPDATE club_members SET custom_role_id =
  (SELECT r.id FROM club_roles r WHERE r.club_id = club_members.club_id AND r.name = '부회장')
  WHERE (club_id, user_id) IN (VALUES (1, 3), (2, 5));
UPDATE club_members SET custom_role_id =
  (SELECT r.id FROM club_roles r WHERE r.club_id = club_members.club_id AND r.name = '총무')
  WHERE (club_id, user_id) IN (VALUES (1, 4));

INSERT INTO schedules (club_id, venue_id, created_by, title, description, start_at, end_at, capacity, fee, rsvp_deadline) VALUES
  (1, 1, 1, '토요 정기 운동',     '복식 위주로 진행합니다',   '2026-11-21 09:00:00', '2026-11-21 12:00:00', 20, 5000,  '2026-11-20 22:00:00'),
  (1, 5, 3, '마포 원정 번개',     '마포 체육센터 대관',       '2026-11-26 19:00:00', '2026-11-26 21:00:00', 12, 8000,  NULL),
  (2, 2, 2, '수요 야간 풋살',     '5:5 미니게임',            '2026-11-25 20:00:00', '2026-11-25 22:00:00', 12, 10000, NULL),
  (3, 3, 3, '주말 레슨 + 게임',   NULL,                      '2026-11-22 08:00:00', '2026-11-22 11:00:00', 8,  15000, NULL),
  (1, 1, 1, '평일 새벽 랠리',     '소수 정예 랠리 연습',      '2026-11-24 06:30:00', '2026-11-24 08:00:00', 2,  3000,  NULL),
  (1, 1, 1, '11월 둘째 주 정기 운동', NULL,                  '2026-11-14 09:00:00', '2026-11-14 12:00:00', 20, 5000,  NULL);

INSERT INTO rsvps (schedule_id, user_id, response, comment) VALUES
  (1, 1, 'attend', NULL),
  (1, 4, 'attend', '셔틀콕 챙겨갈게요'),
  (1, 3, 'maybe',  '오전 일정 확인 중'),
  (1, 6, 'absent', '이번 주는 쉽니다'),
  (2, 3, 'attend', NULL),
  (3, 2, 'attend', NULL),
  (3, 1, 'attend', NULL),
  (3, 5, 'absent', '출장'),
  (5, 1, 'attend', NULL),
  (5, 4, 'attend', NULL),
  (6, 1, 'attend', NULL),
  (6, 3, 'attend', NULL);

INSERT INTO ledgers (club_id, recorded_by, member_id, type, category, amount, memo, occurred_at) VALUES
  (1, 4, 1,    'income',  'monthly_fee',  20000, '11월 회비', '2026-11-01'),
  (1, 4, 3,    'income',  'monthly_fee',  20000, '11월 회비', '2026-11-02'),
  (1, 4, 6,    'income',  'monthly_fee',  20000, '11월 회비', '2026-11-03'),
  (1, 4, 4,    'income',  'monthly_fee',  20000, '11월 회비', '2026-11-03'),
  (1, 4, NULL, 'expense', 'court_rental', 60000, '11/21 코트 대관료', '2026-11-10'),
  (1, 4, NULL, 'expense', 'equipment',    15000, '셔틀콕 1박스', '2026-11-12'),
  (2, 2, 1,    'income',  'monthly_fee',  30000, '11월 회비', '2026-11-05');

INSERT INTO chat_rooms (type, club_id, user_a_id, user_b_id) VALUES
  ('club',   1,    NULL, NULL),
  ('club',   2,    NULL, NULL),
  ('direct', NULL, 1,    2),
  ('direct', NULL, 3,    6);

INSERT INTO messages (room_id, sender_id, content, type, created_at) VALUES
  (1, 1, '잠실 셔틀콕즈 단체방이 생성되었습니다.', 'system', '2026-09-01 10:00:00'),
  (1, 1, '이번 주 토요일 9시 정기 운동 있습니다!',  'text',   '2026-11-17 20:00:00'),
  (1, 4, '11월 회비 아직 안 내신 분들 입금 부탁드려요', 'text', '2026-11-17 20:05:00'),
  (1, 6, '이번 주는 불참합니다 ㅠㅠ',               'text',   '2026-11-17 21:10:00'),
  (2, 2, '수요일 8시 풋살 인원 모집합니다',          'text',   '2026-11-18 09:00:00'),
  (3, 2, '민수님 혹시 풋살도 같이 하실래요?',        'text',   '2026-11-16 18:00:00'),
  (3, 1, '좋아요! 수요일에 갈게요',                  'text',   '2026-11-16 18:03:00'),
  (4, 6, '테니스 클럽 가입 신청했어요. 승인 부탁드려요!', 'text', '2026-11-15 12:00:00');
`;

/** DATABASE_URL 의 DB가 없으면 같은 서버의 postgres DB에 접속해 만든다 */
async function createDatabaseIfMissing() {
  const url = new URL(DATABASE_URL);
  const dbName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!dbName) throw new Error('DATABASE_URL 에 DB 이름이 없습니다 (예: postgres://localhost:5432/wheretoplay).');
  url.pathname = '/postgres';
  const admin = new Client({ connectionString: url.toString() });
  try {
    await admin.connect();
  } catch {
    return; // postgres DB에 못 붙으면 만들기는 건너뛰고, 아래에서 원래 DB 연결 오류를 보여 준다
  }
  try {
    const { rows } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (rows.length === 0) {
      await admin.query(`CREATE DATABASE "${dbName.replace(/"/g, '""')}"`);
      log(`✅ DB 생성: ${dbName}`);
    }
  } finally {
    await admin.end();
  }
}

async function run() {
  if (!DATABASE_URL) {
    console.error('❌ DATABASE_URL 이 없습니다. backend/.env 에 넣어 주세요 (backend/.env.example 참고).');
    process.exit(1);
  }
  await createDatabaseIfMissing();

  const pool = new Pool({ connectionString: DATABASE_URL });
  try {
    await pool.query(`DROP TABLE IF EXISTS ${TABLES.join(', ')} CASCADE`);
    await pool.query(`DROP FUNCTION IF EXISTS ${FUNCTIONS.join(', ')} CASCADE`);
    log('✅ 기존 테이블 삭제');
    await migrate(pool, { log });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(SEED);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(`더미 데이터 삽입 실패: ${err.message}`);
    } finally {
      client.release();
    }

    const tables = TABLES.filter((t) => t !== 'schema_migrations');
    const existing = (await pool.query('SELECT tablename FROM pg_tables WHERE schemaname = current_schema()')).rows.map(
      (r) => r.tablename
    );
    const counts = tables
      .filter((t) => existing.includes(t))
      .map((t) => `SELECT '${t}' AS tbl, COUNT(*)::int AS cnt FROM ${t}`)
      .join(' UNION ALL ');
    const { rows } = await pool.query(counts);
    log('✅ 더미 데이터 삽입 완료');
    if (!QUIET) console.table(rows);
    log(`🐘 DB: ${new URL(DATABASE_URL).pathname.slice(1)}`);
    log(`🔑 더미 계정 비밀번호: ${DUMMY_PASSWORD} (예: minsu@test.com)`);
    log(`🛡️  최고 관리자: admin@test.com / ${DUMMY_PASSWORD}`);
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('❌ DB 초기화 실패:', err.message);
  process.exit(1);
});
