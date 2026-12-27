/**
 * 동호회 조건 검색 — 실력·활동 요일·월 회비로 동호회를 거른다 (2026-12-22, 로드맵 2단계 '동호회 검색 강화')
 *
 * 동호회의 실력(clubs.skill_level)과 활동 시간(clubs.activity_time)은 회장이 자유롭게 적는 글자라
 * ('초보~중수', 'C조 이상', 'NTRP 2.5~3.5', '매주 화·목 19:00~22:00') 여기서 읽어 낸다. DB 구조는 그대로다.
 *   실력  : 글자에서 초보·중수·고수 중 어디에 걸치는지 읽는다. 읽을 수 없으면(빈 칸 포함) 실력 조건에서는 빠진다.
 *   요일  : 반복 일정 규칙의 요일 + 활동 시간 글자의 요일. 둘 다 없으면 최근 30일에 모인 요일.
 *           어느 쪽에도 없으면 요일 조건에서는 빠진다. 여러 요일을 고르면 하나라도 모이면 맞는 것으로 본다.
 *   월 회비: 고른 금액 이하 (회비를 적지 않은 동호회는 0원 = 회비 없음)
 *
 * 사용 예)
 *   const { filter, error } = parseClubFilter(req.query);   // 조건이 없으면 filter 는 null
 *   const clubIds = await findMatchingClubIds(dbAll, filter, { where, params });
 */

const SKILLS = ['beginner', 'intermediate', 'advanced']; // 초보(입문 포함), 중수, 고수
const MAX_FEE = 10000000;
const RECENT_DAYS = 30;

/* ---------------------------------------------------------------- */
/* 실력 글자 읽기                                                     */
/* ---------------------------------------------------------------- */

const ANY_SKILL_RE = /누구나|전\s*급수|전\s*실력|모든|전체|무관|상관\s*없|제한\s*없/;

// 배드민턴 급수: 초심·D조 → 초보, C조 → 중수, B조 이상 → 고수
const GRADE_LEVEL = { D: 0, C: 1, B: 2, A: 2, S: 2 };
// 테니스 NTRP: 3.0 미만 초보, 3.0~3.9 중수, 4.0 이상 고수
const ntrpLevel = (n) => (n < 3 ? 0 : n < 4 ? 1 : 2);

const SKILL_TOKEN_RE =
  /(입문|왕?초보|초심|초급|비기너)|(중수|중급)|(고수|고급|상급|선출|자강)|([A-DS])조|(?:NTRP\s*(\d(?:\.\d)?)|(\d\.\d))/gi;

function tokenLevel(m) {
  if (m[1]) return 0;
  if (m[2]) return 1;
  if (m[3]) return 2;
  if (m[4]) return GRADE_LEVEL[m[4].toUpperCase()];
  return ntrpLevel(Number(m[5] ?? m[6]));
}

/** 실력 글자 → ['beginner', ...] (낮은 순). 읽을 수 없으면 빈 배열 */
function parseSkillLevels(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  if (ANY_SKILL_RE.test(text)) return [...SKILLS];
  // 줄여 쓴 말을 풀어 쓴다: 초중급 → 초급~중급, 중고급 → 중급~고급, D~C조 → D조~C조, NTRP 3~4 → NTRP 3~NTRP 4
  const t = text
    .replace(/초\s*[·,/]?\s*중\s*(급|수)/g, '초급~중급')
    .replace(/중\s*[·,/]?\s*고\s*(급|수)/g, '중급~고급')
    .replace(/([A-DS])\s*[~\-–∼〜·,/]\s*([A-DS])\s*조/gi, '$1조~$2조')
    .replace(/(NTRP\s*\d(?:\.\d)?)\s*[~\-–∼〜]\s*(?=\d)/gi, '$1~NTRP ');

  const tokens = [...t.matchAll(SKILL_TOKEN_RE)].map((m) => ({
    level: tokenLevel(m),
    start: m.index,
    end: m.index + m[0].length,
  }));
  const found = new Set();
  const excluded = new Set();
  const addRange = (a, b) => {
    for (let i = Math.min(a, b); i <= Math.max(a, b); i += 1) found.add(i);
  };
  tokens.forEach((tok, i) => {
    const after = t.slice(tok.end);
    if (/^\s*자?\s*(는|은)?\s*(사절|불가|제외)/.test(after)) {
      excluded.add(tok.level);
      return;
    }
    found.add(tok.level);
    if (/^\s*자?\s*(이상|부터|↑|\+)/.test(after)) addRange(tok.level, 2);
    if (/^\s*자?\s*(이하|까지|↓)/.test(after)) addRange(0, tok.level);
    const next = tokens[i + 1];
    if (next && /^\s*자?\s*[~\-–∼〜]\s*$/.test(t.slice(tok.end, next.start))) addRange(tok.level, next.level);
  });
  return SKILLS.filter((_, i) => found.has(i) && !excluded.has(i));
}

/* ---------------------------------------------------------------- */
/* 활동 시간 글자에서 요일 읽기                                        */
/* ---------------------------------------------------------------- */

const DAY_NUMBER = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };

/** 활동 시간 글자 → 요일 번호(0 일 ~ 6 토, 작은 순). '월 2회'·'12월'처럼 요일이 아닌 월·일은 빼고 읽는다 */
function parseActivityDays(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const days = new Set();
  if (/매일/.test(text)) return [0, 1, 2, 3, 4, 5, 6];
  if (/평일|주중/.test(text)) [1, 2, 3, 4, 5].forEach((d) => days.add(d));
  if (/주말/.test(text)) [0, 6].forEach((d) => days.add(d));

  const tokens = text
    .replace(/\d{1,2}\s*:\s*\d{2}/g, ' ') // 시각
    // 월 2회, 일 2시간. '토요일 3시간'·'토·일 3시간'의 일은 요일이라 남긴다
    .replace(/(?<!요|[월화수목금토일]\s*[·,/]\s*|[월화수목금토])[월일]\s*\d+(\s*[~\-–∼〜]\s*\d+)?\s*(회|번|시간)/g, ' ')
    .replace(/\d+[월일](?!요일)/g, ' ') // 12월, 15일 ('7~9 월'처럼 띄어 쓴 것은 요일)
    .replace(/매주|격주|매월|매달|평일|주중|주말|요일|마다|오전|오후|저녁|새벽|아침|점심|밤|낮/g, ' ')
    .replace(/([월화수목금토일])\s*(와|과|및|하고)\s*(?=[월화수목금토일])/g, '$1 ')
    .replace(/\s*[~\-–∼〜]\s*/g, '~')
    .replace(/[^가-힣~]+/g, ' ')
    .split(' ');
  tokens.forEach((raw) => {
    const token = raw.replace(/^~+|~+$/g, '');
    const range = token.match(/^([월화수목금토일])~([월화수목금토일])$/);
    if (range) {
      const last = DAY_NUMBER[range[2]];
      let d = DAY_NUMBER[range[1]];
      days.add(d);
      while (d !== last) {
        d = (d + 1) % 7;
        days.add(d);
      }
    } else if (/^[월화수목금토일]+$/.test(token)) {
      [...token].forEach((c) => days.add(DAY_NUMBER[c]));
    }
  });
  return [...days].sort((a, b) => a - b);
}

/* ---------------------------------------------------------------- */
/* 조건 읽기와 동호회 고르기                                           */
/* ---------------------------------------------------------------- */

const listOf = (raw) => String(raw).split(',').map((x) => x.trim()).filter(Boolean);

/**
 * 쿼리 → { filter } | { error }
 *   skill=beginner,intermediate   days=2,4 (0 일 ~ 6 토)   fee_max=30000
 * 조건이 하나도 없으면 filter 는 null. 빈 값(skill=)은 없는 것으로 본다.
 */
function parseClubFilter(query = {}) {
  const filter = { skills: [], days: [], feeMax: null };
  if (query.skill !== undefined) {
    const skills = [...new Set(listOf(query.skill))];
    if (skills.some((s) => !SKILLS.includes(s))) {
      return { error: `skill 은 ${SKILLS.join(', ')} 중에서 쉼표로 이어 보내 주세요.` };
    }
    filter.skills = skills;
  }
  if (query.days !== undefined) {
    const days = [...new Set(listOf(query.days))];
    if (days.some((d) => !/^[0-6]$/.test(d))) {
      return { error: 'days 는 0(일)~6(토) 숫자를 쉼표로 이어 보내 주세요.' };
    }
    filter.days = days.map(Number);
  }
  if (query.fee_max !== undefined && String(query.fee_max).trim() !== '') {
    const raw = String(query.fee_max).trim();
    if (!/^\d+$/.test(raw) || Number(raw) > MAX_FEE) {
      return { error: `fee_max 는 0~${MAX_FEE} 사이의 정수(원)로 보내 주세요.` };
    }
    filter.feeMax = Number(raw);
  }
  const empty = filter.skills.length === 0 && filter.days.length === 0 && filter.feeMax === null;
  return { filter: empty ? null : filter };
}

/** 동호회 목록 → Map(동호회 id → 요일 Set) */
async function loadClubDays(dbAll, clubs) {
  const result = new Map(clubs.map((c) => [c.id, new Set(parseActivityDays(c.activity_time))]));
  if (clubs.length === 0) return result;
  const repeats = await dbAll(
    `SELECT club_id, weekdays FROM schedule_repeats
     WHERE club_id = ANY(?::int[]) AND stopped_at IS NULL
       AND (until_date IS NULL OR until_date >= LOCALTIMESTAMP(0)::date)`,
    [clubs.map((c) => c.id)]
  );
  repeats.forEach((r) => r.weekdays.forEach((d) => result.get(r.club_id).add(d)));

  const unknown = clubs.map((c) => c.id).filter((id) => result.get(id).size === 0);
  if (unknown.length > 0) {
    const recent = await dbAll(
      `SELECT DISTINCT club_id, EXTRACT(DOW FROM start_at)::int AS weekday FROM schedules
       WHERE club_id = ANY(?::int[])
         AND start_at < LOCALTIMESTAMP(0)
         AND start_at >= LOCALTIMESTAMP(0) - make_interval(days => ?::int)`,
      [unknown, RECENT_DAYS]
    );
    recent.forEach((r) => result.get(r.club_id).add(r.weekday));
  }
  return result;
}

/**
 * 조건에 맞는 동호회 id 목록.
 * where·params: 장소(별칭 v) 조건. 지도 영역·종목처럼 이미 정해진 범위 안의 동호회만 살펴본다.
 */
async function findMatchingClubIds(dbAll, filter, { where = [], params = [] } = {}) {
  const conditions = [...where];
  const values = [...params];
  if (filter.feeMax !== null) {
    conditions.push('c.monthly_fee <= ?');
    values.push(filter.feeMax);
  }
  let clubs = await dbAll(
    `SELECT c.id, c.skill_level, c.activity_time
     FROM clubs c JOIN venues v ON v.id = c.venue_id
     ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}`,
    values
  );
  if (filter.skills.length > 0) {
    clubs = clubs.filter((c) => parseSkillLevels(c.skill_level).some((s) => filter.skills.includes(s)));
  }
  if (filter.days.length > 0) {
    const daysByClub = await loadClubDays(dbAll, clubs);
    clubs = clubs.filter((c) => filter.days.some((d) => daysByClub.get(c.id).has(d)));
  }
  return clubs.map((c) => c.id);
}

module.exports = { SKILLS, parseSkillLevels, parseActivityDays, parseClubFilter, findMatchingClubIds };
