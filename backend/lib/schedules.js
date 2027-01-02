/**
 * 일정(스케줄) & 참석 투표(RSVP) 공용 함수
 *
 * server.js 에서 분리했다(동작은 그대로). routes/schedules.js 가 쓴다.
 * 일정 시각은 현지 시각(KST) 문자열 'YYYY-MM-DD HH:MM:SS' 로 저장/비교한다.
 *
 * 사용 예)
 *   const scheduleHelpers = createScheduleHelpers({ dbGet, dbAll });
 */
const { optionalInt } = require('./params');

const RSVP_RESPONSES = ['attend', 'absent', 'maybe'];
const pad2 = (n) => String(n).padStart(2, '0');
const nowLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};

/** 'YYYY-MM-DDTHH:MM' / 'YYYY-MM-DD HH:MM[:SS]' → 'YYYY-MM-DD HH:MM:SS' (잘못된 값이면 null) */
function normalizeDateTime(value) {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, sec = '00'] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(sec));
  // 2026-02-30 같은 존재하지 않는 날짜 걸러내기
  if (date.getFullYear() !== Number(y) || date.getMonth() !== Number(mo) - 1 || date.getDate() !== Number(d)) return null;
  if (Number(h) > 23 || Number(mi) > 59 || Number(sec) > 59) return null;
  return `${y}-${mo}-${d} ${h}:${mi}:${sec}`;
}

/** 자리표시자 순서: 보는 사람 id 두 번(내 응답, 내가 확정 게스트인지), 그다음 WHERE 의 값 */
const SCHEDULE_SELECT = `
  SELECT s.id, s.club_id, s.title, s.description, s.start_at, s.end_at, s.capacity, s.fee,
         s.rsvp_deadline, s.created_at, s.guest_slots, s.repeat_id, s.repeat_date, s.repeat_custom,
         (SELECT json_build_object('weekdays', sr.weekdays, 'interval_weeks', sr.interval_weeks,
                                   'until', sr.until_date, 'active', sr.stopped_at IS NULL)
          FROM schedule_repeats sr WHERE sr.id = s.repeat_id) AS repeat_info,
         v.id AS venue_id, v.name AS venue_name, v.address AS venue_address,
         u.id AS creator_id, u.nickname AS creator_nickname,
         COALESCE(SUM((r.response = 'attend')::int), 0) AS attend_count,
         COALESCE(SUM((r.response = 'maybe')::int), 0)  AS maybe_count,
         COALESCE(SUM((r.response = 'absent')::int), 0) AS absent_count,
         (SELECT me.response FROM rsvps me WHERE me.schedule_id = s.id AND me.user_id = ?) AS my_response,
         EXISTS (SELECT 1 FROM schedule_guests mg
                 WHERE mg.schedule_id = s.id AND mg.user_id = ? AND mg.status = 'approved') AS am_guest,
         (SELECT COUNT(*) FROM schedule_guests g WHERE g.schedule_id = s.id AND g.status = 'approved') AS guest_count,
         (SELECT COUNT(*) FROM schedule_guests g WHERE g.schedule_id = s.id AND g.status = 'pending')  AS guest_pending_count,
         (s.start_at <= LOCALTIMESTAMP(0))::int AS is_started,
         (s.rsvp_deadline IS NOT NULL AND s.rsvp_deadline <= LOCALTIMESTAMP(0))::int AS is_deadline_passed
  FROM schedules s
  LEFT JOIN venues v ON v.id = s.venue_id
  LEFT JOIN users u ON u.id = s.created_by
  LEFT JOIN rsvps r ON r.schedule_id = s.id`;

function scheduleDto(s) {
  // 정원은 회원 참석 + 급구로 확정된 비회원을 합쳐서 센다
  const guestCount = s.guest_count ?? 0;
  const isFull = s.capacity != null && s.attend_count + guestCount >= s.capacity;
  const voteClosed = s.is_started === 1 || s.is_deadline_passed === 1;
  let closeReason = null;
  if (s.is_started === 1) closeReason = 'started';
  else if (s.is_deadline_passed === 1) closeReason = 'deadline';
  else if (isFull) closeReason = 'full';

  return {
    id: s.id,
    club_id: s.club_id,
    title: s.title,
    description: s.description,
    start_at: s.start_at,
    end_at: s.end_at,
    venue: s.venue_id ? { id: s.venue_id, name: s.venue_name, address: s.venue_address } : null,
    capacity: s.capacity,
    fee: s.fee,
    rsvp_deadline: s.rsvp_deadline,
    counts: { attend: s.attend_count, maybe: s.maybe_count, absent: s.absent_count },
    // 급구(비회원 모집). slots: 모집 인원(null = 급구하지 않음), approved: 확정, pending: 승인 대기,
    // open: 지금 신청을 받을 수 있는지
    guest: {
      slots: s.guest_slots ?? null,
      approved: guestCount,
      pending: s.guest_pending_count ?? 0,
      open: s.guest_slots != null && !voteClosed && guestCount < s.guest_slots && !isFull,
    },
    // 반복으로 만든 일정이면 그 반복 규칙 (2026-12-21). until: 끝나는 날(null 이면 끝없이), active: 반복 중인지,
    // custom: '이 날짜만' 고친 날짜인지('앞으로 전부' 수정이 건드리지 않는다)
    repeat:
      s.repeat_id && s.repeat_info
        ? {
            id: s.repeat_id,
            weekdays: s.repeat_info.weekdays,
            interval_weeks: s.repeat_info.interval_weeks,
            until: s.repeat_info.until ?? null,
            active: Boolean(s.repeat_info.active),
            custom: s.repeat_custom === 1,
          }
        : null,
    my_response: s.my_response ?? null,
    is_closed: closeReason !== null, // 시작됨 / 투표 마감 / 정원 마감
    close_reason: closeReason, // 'started' | 'deadline' | 'full' | null
    can_vote: !voteClosed, // 불참·미정으로 바꾸는 건 정원이 차도 가능
    // 정원이 찼어도 이미 자리가 있는 사람은 참석할 수 있다 (참석 투표한 회원, 게스트로 확정된 뒤 회원이 된 사람)
    can_attend: !voteClosed && (!isFull || s.my_response === 'attend' || s.am_guest === true),
    created_by: s.creator_id ? { id: s.creator_id, nickname: s.creator_nickname } : null,
    created_at: s.created_at,
  };
}

function createScheduleHelpers({ dbGet, dbAll }) {
  /** 일정 상세 + 응답자 명단(닉네임만 공개) */
  async function getScheduleDetail(scheduleId, userId) {
    const row = await dbGet(`${SCHEDULE_SELECT} WHERE s.id = ? GROUP BY s.id, v.id, u.id`, [userId, userId, scheduleId]);
    if (!row) return null;
    const people = await dbAll(
      `SELECT r.user_id, r.response, r.comment, u.nickname, u.profile_image
       FROM rsvps r JOIN users u ON u.id = r.user_id
       WHERE r.schedule_id = ? ORDER BY r.updated_at, r.id`,
      [scheduleId]
    );
    const pick = (resp) =>
      people
        .filter((p) => p.response === resp)
        .map((p) => ({ user_id: p.user_id, nickname: p.nickname, profile_image: p.profile_image, comment: p.comment }));
    // 급구로 참여가 확정된 비회원 (닉네임만, 신청 한마디는 운영진 목록에서만 본다). guest_id: 확정 취소에 쓰는 신청 ID
    const guests = await dbAll(
      `SELECT g.id AS guest_id, g.user_id, u.nickname, u.profile_image
       FROM schedule_guests g JOIN users u ON u.id = g.user_id
       WHERE g.schedule_id = ? AND g.status = 'approved' ORDER BY g.updated_at, g.id`,
      [scheduleId]
    );
    return {
      ...scheduleDto(row),
      attendees: { attend: pick('attend'), maybe: pick('maybe'), absent: pick('absent'), guests },
    };
  }

  /**
   * 일정 입력값 검증 (생성·수정 공용)
   * 반환: { data: { title, description, startAt, endAt, capacity, fee, deadline, venueId, guestSlots, guestSlotsGiven } }
   *     | { error }
   */
  async function validateScheduleInput(raw, club) {
    const b = raw || {};
    const title = String(b.title || '').trim();
    const description = b.description ? String(b.description).trim() : null;
    const startAt = normalizeDateTime(b.start_at);
    const endAt = b.end_at ? normalizeDateTime(b.end_at) : null;
    const deadline = b.rsvp_deadline ? normalizeDateTime(b.rsvp_deadline) : null;
    const capacity = optionalInt(b.capacity, 1, 999);
    const fee = optionalInt(b.fee, 0, 1000000);
    const venueId = optionalInt(b.venue_id, 1, Number.MAX_SAFE_INTEGER);
    // 급구 인원: 키가 없으면 '주지 않음'(수정할 때 기존 값 유지), null·'' 이면 급구 끄기
    const guestSlotsGiven = Object.prototype.hasOwnProperty.call(b, 'guest_slots');
    const guestSlots = guestSlotsGiven ? optionalInt(b.guest_slots, 1, 99) : null;
    const now = nowLocal();

    if (!title || title.length > 50) return { error: '일정 제목은 1~50자로 입력해 주세요.' };
    if (description && description.length > 500) return { error: '설명은 500자 이내로 입력해 주세요.' };
    if (!startAt) return { error: '모임 시작 일시를 올바르게 입력해 주세요.' };
    if (startAt <= now) return { error: '모임 시작 일시는 현재 이후여야 합니다.' };
    if (b.end_at && !endAt) return { error: '종료 일시 형식이 올바르지 않습니다.' };
    if (endAt && endAt <= startAt) return { error: '종료 일시는 시작 일시 이후여야 합니다.' };
    if (b.rsvp_deadline && !deadline) return { error: '투표 마감 일시 형식이 올바르지 않습니다.' };
    if (deadline && (deadline <= now || deadline > startAt)) {
      return { error: '투표 마감은 지금 이후, 모임 시작 전이어야 합니다.' };
    }
    if (capacity === undefined) return { error: '정원은 1~999 사이의 숫자로 입력해 주세요.' };
    if (fee === undefined) return { error: '참가비는 0~1,000,000원 사이로 입력해 주세요.' };
    if (venueId === undefined) return { error: '잘못된 장소입니다.' };
    if (guestSlots === undefined) return { error: '게스트 인원은 1~99명 사이로 입력해 주세요.' };
    if (guestSlots != null && capacity != null && guestSlots > capacity) {
      return { error: '게스트 인원은 정원보다 많을 수 없습니다.' };
    }

    const finalVenueId = venueId ?? club.venue_id;
    // 승인된 장소이거나, 승인 대기 중이라도 이 동호회의 주 활동 장소면 허용
    const venue = await dbGet("SELECT id FROM venues WHERE id = ? AND (status = 'approved' OR id = ?)", [
      finalVenueId,
      club.venue_id,
    ]);
    if (!venue) return { error: '존재하지 않는 장소입니다.' };

    return {
      data: {
        title,
        description,
        startAt,
        endAt,
        capacity,
        fee: fee ?? 0,
        deadline,
        venueId: finalVenueId,
        guestSlots,
        guestSlotsGiven,
      },
    };
  }

  return { getScheduleDetail, validateScheduleInput };
}

module.exports = {
  createScheduleHelpers,
  RSVP_RESPONSES,
  SCHEDULE_SELECT,
  scheduleDto,
  normalizeDateTime,
  nowLocal,
};
