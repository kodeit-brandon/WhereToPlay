import { Activity, AlarmClock, Check, Clock, Flame, Lock, Trophy, UserCheck, UserPlus, Users, Wallet } from 'lucide-react';
import Badge from './Badge';
import { SportIconTile } from './SportIcon';
import { activityLines } from '../utils/clubActivity';

/** 모집 상태 → 뱃지 문구/아이콘/색상 */
export function recruitBadge(club) {
  if (club.recruit_status === 'closed') {
    return { text: '모집 마감', icon: Lock, className: 'bg-gray-100 text-gray-500' };
  }
  if (club.recruit_status === 'closing_soon') {
    return { text: '마감임박', icon: AlarmClock, className: 'bg-orange-50 text-orange-600' };
  }
  if (club.is_new) {
    return { text: '신규 모집중', icon: Flame, className: 'bg-red-50 text-red-500' };
  }
  return { text: '모집중', icon: UserPlus, className: 'bg-brand-50 text-brand-600' };
}

const won = (n) => (n > 0 ? `월 ${n.toLocaleString()}원` : '회비 없음');

function InfoRow({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-2 text-[13px]">
      <Icon className="w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />
      <span className="text-gray-500 w-14 shrink-0">{label}</span>
      <span className="text-gray-900 font-medium truncate">{value || '-'}</span>
    </div>
  );
}

/** 내 가입 상태 + 모집 상태 → 가입 버튼 문구/스타일. 모집이 끝났으면 null ('문의하기'만 보인다) */
function joinButton(club, joining) {
  if (joining) return { label: '신청 중…', disabled: true, style: 'primary' };
  if (club.my_status === 'pending') return { label: '신청 완료', disabled: true, style: 'done' };
  if (club.my_status === 'approved') return { label: '가입 완료', disabled: true, style: 'done' };
  if (club.my_status === 'rejected') return { label: '가입 불가', disabled: true, style: 'done' };
  if (club.recruit_status === 'closed') return null;
  return { label: '가입 신청', disabled: false, style: 'primary' };
}

const BUTTON_STYLE = {
  primary: 'bg-brand-500 text-white hover:bg-brand-600',
  done: 'bg-brand-50 text-brand-600 cursor-default',
};

export default function ClubCard({ club, sport, joining = false, highlight = false, onJoin, onContact }) {
  const badge = recruitBadge(club);
  const closed = club.recruit_status === 'closed';
  const btn = joinButton(club, joining);
  // 회원은 문의 대신 동호회 채팅을 쓴다 (서버도 회원의 문의는 받지 않는다)
  const canContact = club.my_status !== 'approved';
  const memberText = club.max_members
    ? `${club.member_count} / ${club.max_members}명`
    : `${club.member_count}명 · 정원 제한 없음`;
  // 최근 한 달 활동 (가입 전에 실제로 모이는 동호회인지 비교)
  const activity = activityLines(club.activity);

  return (
    <li
      id={`club-${club.id}`}
      aria-current={highlight ? 'true' : undefined}
      className={`bg-white rounded-2xl shadow-card p-4 scroll-mt-32 ${closed ? 'opacity-70' : ''} ${highlight ? 'ring-2 ring-brand-500' : ''}`}
    >
      <div className="flex gap-3">
        {/* 왼쪽: 메뉴 정보 */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge icon={badge.icon} className={badge.className}>
              {badge.text}
            </Badge>
            {!club.is_public && <Badge className="bg-gray-100 text-gray-500">비공개</Badge>}
          </div>
          <h3 className="mt-1.5 text-base font-bold text-gray-900 truncate">{club.name}</h3>
          {club.description && (
            <p className="mt-0.5 text-[13px] text-gray-500 line-clamp-2">{club.description}</p>
          )}
        </div>

        {/* 오른쪽: 메뉴 사진 자리 */}
        {club.cover_image ? (
          <div className="w-20 h-20 shrink-0 rounded-xl overflow-hidden">
            <img src={club.cover_image} alt={club.name} className="w-full h-full object-cover" />
          </div>
        ) : (
          <SportIconTile name={sport} className="w-20 h-20 rounded-xl" iconClassName="w-9 h-9" strokeWidth={1.6} />
        )}
      </div>

      <div className="mt-3 p-3 rounded-xl bg-gray-50 space-y-1.5">
        <InfoRow icon={Users} label="회원 수" value={memberText} />
        {activity && <InfoRow icon={Activity} label="활동량" value={activity.volume} />}
        {activity?.rate && <InfoRow icon={UserCheck} label="참석률" value={activity.rate} />}
        <InfoRow icon={Trophy} label="실력" value={club.skill_level} />
        <InfoRow icon={Clock} label="활동 시간" value={club.activity_time} />
        <InfoRow icon={Wallet} label="회비" value={won(club.monthly_fee)} />
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="min-w-0 text-xs text-gray-400 truncate">회장 {club.owner?.nickname}</span>
        <div className="shrink-0 flex gap-2">
          {canContact && (
            <button
              type="button"
              onClick={() => onContact(club)}
              className="h-10 px-4 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 active:scale-95"
            >
              문의하기
            </button>
          )}
          {btn && (
            <button
              type="button"
              onClick={() => onJoin(club)}
              disabled={btn.disabled}
              className={`inline-flex items-center gap-1 h-10 px-4 rounded-xl text-sm font-semibold transition-colors enabled:active:scale-95
                ${BUTTON_STYLE[btn.style]}`}
            >
              {btn.style === 'done' && club.my_status !== 'rejected' && <Check className="w-4 h-4" aria-hidden="true" />}
              {btn.label}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
