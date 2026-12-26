import { AlarmClock, Pencil, Repeat, Trash2, UserPlus, Users, Wallet } from 'lucide-react';
import Avatar from './Avatar';
import GuestApplications from './GuestApplications';
import GuestNeedToggle from './GuestNeedToggle';
import Badge from './Badge';
import { ClockIcon, PinIcon } from './Icons';
import { RESPONSE_META, statusBadge } from './ScheduleCard';
import { formatDate, formatTimeRange, parseLocal, formatTime, won } from '../utils/datetime';
import { repeatLabel, shortDate } from '../utils/repeat';

const VOTE_ORDER = ['attend', 'maybe', 'absent'];
const VOTE_ACTIVE = {
  attend: 'bg-brand-500 text-white border-brand-500 shadow-md',
  maybe: 'bg-amber-400 text-white border-amber-400 shadow-md',
  absent: 'bg-gray-700 text-white border-gray-700 shadow-md',
};

function InfoLine({ icon, children }) {
  return (
    <p className="flex items-start gap-2 text-sm text-gray-600">
      <span className="mt-0.5 text-gray-400 shrink-0">{icon}</span>
      <span>{children}</span>
    </p>
  );
}

/**
 * 일정 상세 + 투표 + 참석자 명단 (BottomSheet 안에 들어가는 내용)
 * '게스트 필요'(비회원 게스트, 예전 이름 급구) 중이거나 확정된 게스트가 있으면 게스트 칸을 보여 주고,
 * 운영진(canManage)에게는 승인 대기 신청의 승인·거절을 보여 준다. 처리 후 onGuestChanged(message) 를 부른다.
 * 운영진에게는 시작 전 일정마다 게스트 칸이 보이고, 여기서 그 날짜만 '게스트 필요'를 켜고 끈다(2026-12-21).
 * 반복으로 만든 일정이면 반복 규칙을 한 줄로 보여 주고, 운영진에게는 '반복 그만하기'(onStopRepeat)를 보여 준다.
 */
export default function ScheduleSheet({
  schedule: s,
  loading,
  voting,
  canSeeList,
  canManage,
  onVote,
  onEdit,
  onDelete,
  onStopRepeat,
  onGuestChanged,
  onAuthError,
}) {
  if (loading || !s) {
    return (
      <div className="py-10 space-y-3 animate-pulse">
        <div className="h-5 w-1/3 bg-gray-200 rounded" />
        <div className="h-7 w-2/3 bg-gray-200 rounded" />
        <div className="h-24 bg-gray-100 rounded-2xl" />
        <div className="h-14 bg-gray-100 rounded-2xl" />
      </div>
    );
  }

  const badge = statusBadge(s);
  const deadline = parseLocal(s.rsvp_deadline);
  const voted = Boolean(s.my_response);
  const showList = voted || canSeeList;
  const guest = s.guest || { slots: null, approved: 0, pending: 0, open: false };
  const guestList = s.attendees?.guests || [];
  // 게스트 필요를 끈 뒤에도 확정된 게스트나 남은 신청이 있으면 칸을 남긴다
  const hasGuestInfo = guest.slots != null || guest.approved > 0 || (canManage && guest.pending > 0);
  // 운영진은 시작 전 일정이면 언제든 '게스트 필요'를 켤 수 있다
  const canToggleGuest = canManage && s.close_reason !== 'started';
  const showGuest = hasGuestInfo || canToggleGuest;

  let notice = null;
  if (s.close_reason === 'started') notice = '이미 시작했거나 지난 일정이라 투표할 수 없어요.';
  else if (s.close_reason === 'deadline') notice = '투표가 마감되었어요.';
  else if (s.close_reason === 'full' && s.my_response !== 'attend') notice = '정원이 다 찼어요. 불참·미정으로만 응답할 수 있어요.';

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <Badge icon={badge.icon} className={badge.className}>
          {badge.text}
        </Badge>
        {/* 회장·일정 관리 운영진 전용 */}
        {canManage && (
          <div className="flex gap-1.5">
            {s.close_reason !== 'started' && (
              <button
                type="button"
                onClick={() => onEdit(s)}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                수정
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(s)}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-red-200 text-xs font-semibold text-red-500 hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              삭제
            </button>
          </div>
        )}
      </div>
      <h2 id="schedule-sheet-title" className="mt-2 text-xl font-bold text-gray-900">
        {s.title}
      </h2>
      {s.repeat && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="repeat-info">
          <p className="flex items-center gap-1 text-xs text-gray-500">
            <Repeat className="w-3.5 h-3.5 text-brand-500" aria-hidden="true" />
            {repeatLabel(s.repeat)} 반복
            {s.repeat.until ? ` · ${shortDate(s.repeat.until)}까지` : ''}
            {!s.repeat.active && ' · 반복 그만둠'}
            {s.repeat.custom && ' · 이 날짜만 바꿈'}
          </p>
          {canManage && s.repeat.active && onStopRepeat && (
            <button
              type="button"
              onClick={() => onStopRepeat(s)}
              className="h-7 px-2.5 rounded-lg border border-gray-200 text-[11px] font-semibold text-gray-600 hover:bg-gray-50"
            >
              반복 그만하기
            </button>
          )}
        </div>
      )}

      <div className="mt-4 p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-2.5">
        <InfoLine icon={<ClockIcon className="w-4 h-4" />}>
          <b className="text-gray-900">{formatDate(s.start_at)}</b> {formatTimeRange(s.start_at, s.end_at)}
        </InfoLine>
        <InfoLine icon={<PinIcon className="w-4 h-4" />}>
          <b className="text-gray-900">{s.venue?.name || '장소 미정'}</b>
          {s.venue?.address && <span className="block text-xs text-gray-400">{s.venue.address}</span>}
        </InfoLine>
        <InfoLine icon={<Wallet className="w-4 h-4" aria-hidden="true" />}>참가비 {won(s.fee)}</InfoLine>
        <InfoLine icon={<Users className="w-4 h-4" aria-hidden="true" />}>정원 {s.capacity ? `${s.capacity}명` : '제한 없음'}</InfoLine>
        {deadline && (
          <InfoLine icon={<AlarmClock className="w-4 h-4" aria-hidden="true" />}>
            투표 마감 {formatDate(s.rsvp_deadline)} {formatTime(deadline)}
          </InfoLine>
        )}
        {s.description && <p className="pt-2 text-sm text-gray-700 whitespace-pre-line border-t border-gray-200">{s.description}</p>}
      </div>

      {/* 투표 */}
      <h3 className="mt-6 text-[15px] font-bold text-gray-900">참석 여부를 알려주세요</h3>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {VOTE_ORDER.map((key) => {
          const meta = RESPONSE_META[key];
          const active = s.my_response === key;
          const disabled = voting || !s.can_vote || (key === 'attend' && !s.can_attend);
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => !active && onVote(key)}
              aria-pressed={active}
              className={`h-20 rounded-xl border flex flex-col items-center justify-center gap-1 font-semibold text-sm transition
                ${active ? VOTE_ACTIVE[key] : 'bg-white text-gray-700 border-gray-200 enabled:hover:border-gray-300'}
                enabled:active:scale-95 disabled:opacity-40`}
            >
              <meta.icon className="w-6 h-6" aria-hidden="true" />
              {meta.label}
              <span className={`text-[11px] font-medium ${active ? 'text-white/80' : 'text-gray-400'}`}>
                {s.counts[key]}명
              </span>
            </button>
          );
        })}
      </div>
      {notice && <p className="mt-2 text-xs text-center text-gray-500">{notice}</p>}

      {/* 참석자 명단 */}
      <div className="mt-6">
        <h3 className="text-[15px] font-bold text-gray-900">
          참석자 <span className="text-brand-600">{s.counts.attend}</span>
          {guest.approved > 0 && <span className="text-gray-500 font-bold"> + 게스트 {guest.approved}</span>}
          {s.capacity ? <span className="text-gray-400 font-bold"> / {s.capacity}</span> : null}
        </h3>
        {!showList ? (
          <p className="mt-3 py-6 text-center text-sm text-gray-400 bg-gray-50 rounded-2xl">
            투표하면 누가 오는지 볼 수 있어요 👀
          </p>
        ) : s.attendees.attend.length === 0 ? (
          <p className="mt-3 py-6 text-center text-sm text-gray-400 bg-gray-50 rounded-2xl">
            아직 참석을 누른 사람이 없어요.
          </p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="참석자 목록">
            {s.attendees.attend.map((p) => (
              <li key={p.user_id} className="flex items-center gap-1.5 pl-1 pr-3 py-1 rounded-full bg-brand-50">
                <Avatar src={p.profile_image} name={p.nickname} size="w-7 h-7 text-xs" />
                <span className="text-sm font-bold text-brand-600">{p.nickname}</span>
              </li>
            ))}
          </ul>
        )}
        {showList && (s.counts.maybe > 0 || s.counts.absent > 0) && (
          <p className="mt-3 text-xs text-gray-400">
            {s.attendees.maybe.length > 0 && `🤔 미정: ${s.attendees.maybe.map((p) => p.nickname).join(', ')}`}
            {s.attendees.maybe.length > 0 && s.attendees.absent.length > 0 && '  ·  '}
            {s.attendees.absent.length > 0 && `🙅 불참 ${s.attendees.absent.length}명`}
          </p>
        )}
      </div>

      {/* 게스트 필요(비회원 게스트) */}
      {showGuest && (
        <div className="mt-6" data-testid="guest-section">
          <h3 className="flex items-center gap-1.5 text-[15px] font-bold text-gray-900">
            <UserPlus className="w-4 h-4 text-brand-600" aria-hidden="true" />
            게스트
            <span className="text-brand-600">{guest.approved}</span>
            {guest.slots != null && <span className="text-gray-400"> / {guest.slots}</span>}
            {guest.slots == null ? (
              <span className="ml-1 px-1.5 py-0.5 rounded-md bg-gray-100 text-[11px] font-semibold text-gray-500">게스트 필요 꺼짐</span>
            ) : guest.open ? (
              <span className="ml-1 px-1.5 py-0.5 rounded-md bg-orange-50 text-[11px] font-semibold text-orange-600">모집중</span>
            ) : (
              <span className="ml-1 px-1.5 py-0.5 rounded-md bg-gray-100 text-[11px] font-semibold text-gray-500">모집 마감</span>
            )}
          </h3>
          {hasGuestInfo && showList &&
            (guestList.length === 0 ? (
              <p className="mt-2 text-xs text-gray-400">아직 확정된 게스트가 없어요.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2" aria-label="게스트 목록">
                {guestList.map((p) => (
                  <li key={p.user_id} className="flex items-center gap-1.5 pl-1 pr-3 py-1 rounded-full bg-orange-50">
                    <Avatar src={p.profile_image} name={p.nickname} size="w-7 h-7 text-xs" />
                    <span className="text-sm font-bold text-orange-600">{p.nickname}</span>
                  </li>
                ))}
              </ul>
            ))}
          {canToggleGuest && <GuestNeedToggle key={`need-${s.id}-${guest.slots}`} schedule={s} onSaved={onGuestChanged} onAuthError={onAuthError} />}
          {canManage && hasGuestInfo && (
            <GuestApplications
              key={s.id}
              scheduleId={s.id}
              disabled={s.close_reason === 'started'}
              onChanged={onGuestChanged}
              onAuthError={onAuthError}
            />
          )}
        </div>
      )}
    </div>
  );
}
