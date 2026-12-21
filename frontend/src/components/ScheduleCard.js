import { CircleCheck, CircleHelp, CircleX, Flame, Lock } from 'lucide-react';
import Badge from './Badge';
import { ClockIcon, PinIcon } from './Icons';
import { dDay, formatDate, formatTimeRange, parseLocal, weekday, won } from '../utils/datetime';

export const RESPONSE_META = {
  attend: { label: '참석', icon: CircleCheck, chip: 'bg-brand-50 text-brand-600' },
  maybe: { label: '미정', icon: CircleHelp, chip: 'bg-amber-50 text-amber-700' },
  absent: { label: '불참', icon: CircleX, chip: 'bg-gray-100 text-gray-500' },
};

/** 마감 상태 → 뱃지 */
export function statusBadge(s) {
  if (s.close_reason === 'started') return { text: '종료', className: 'bg-gray-100 text-gray-500' };
  if (s.close_reason === 'deadline') return { text: '투표 마감', icon: Lock, className: 'bg-gray-100 text-gray-500' };
  if (s.close_reason === 'full') return { text: '정원 마감', icon: Flame, className: 'bg-red-50 text-red-500' };
  return { text: '모집중', className: 'bg-brand-50 text-brand-600' };
}

export default function ScheduleCard({ schedule: s, onClick }) {
  const start = parseLocal(s.start_at);
  const badge = statusBadge(s);
  const my = RESPONSE_META[s.my_response];
  const dd = dDay(s.start_at);
  // 정원은 회원 참석 + 확정된 게스트를 합쳐 센다 (서버와 같은 기준)
  const joined = s.counts.attend + (s.guest?.approved || 0);
  const ratio = s.capacity ? Math.min(100, Math.round((joined / s.capacity) * 100)) : null;
  const ended = s.close_reason === 'started';

  return (
    <li>
      <button
        type="button"
        onClick={() => onClick(s)}
        aria-label={`${s.title} ${formatDate(s.start_at)}`}
        className={`w-full text-left flex gap-3 p-4 bg-white rounded-2xl shadow-card transition hover:shadow-float active:scale-[0.99]
          ${ended ? 'opacity-70' : ''}`}
      >
        {/* 날짜 타일 */}
        <div
          className={`w-16 shrink-0 rounded-xl py-2 flex flex-col items-center justify-center
            ${dd === 'D-DAY' ? 'bg-red-500 text-white' : ended ? 'bg-gray-100 text-gray-500' : 'bg-brand-50 text-brand-600'}`}
        >
          <span className="text-[11px] font-bold">{start ? `${start.getMonth() + 1}월` : ''}</span>
          <span className="text-2xl font-bold leading-tight">{start?.getDate()}</span>
          <span className="text-[11px] font-bold">{start ? `${weekday(start)}요일` : ''}</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Badge icon={badge.icon} className={badge.className}>
              {badge.text}
            </Badge>
            {!ended && <span className="text-[11px] font-semibold text-gray-400">{dd}</span>}
            {/* 게스트 필요(예전 이름 급구) 일정: 확정 게스트 / 필요 인원, 승인 대기 수 */}
            {!ended && s.guest?.slots != null && (
              <span className="px-1.5 py-0.5 rounded-md bg-orange-50 text-[11px] font-semibold text-orange-600">
                게스트 필요 {s.guest.approved}/{s.guest.slots}
                {s.guest.pending > 0 && ` · 대기 ${s.guest.pending}`}
              </span>
            )}
            {my && (
              <span className="ml-auto">
                <Badge icon={my.icon} className={my.chip}>
                  내 응답: {my.label}
                </Badge>
              </span>
            )}
          </div>
          <h3 className="mt-1 font-bold text-gray-900 truncate">{s.title}</h3>
          <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
            <ClockIcon /> {formatTimeRange(s.start_at, s.end_at)}
            <span className="text-gray-300">·</span> {won(s.fee)}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 truncate">
            <PinIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{s.venue?.name || '장소 미정'}</span>
          </p>

          {/* 참석 인원 */}
          <div className="mt-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-500">참석 확정</span>
              <span className="font-bold text-gray-900">
                <span className={s.close_reason === 'full' ? 'text-red-500' : 'text-brand-600'}>{joined}</span>
                {s.capacity ? ` / ${s.capacity}명` : '명'}
              </span>
            </div>
            {ratio !== null && (
              <div className="mt-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                <div
                  className={`h-full rounded-full ${s.close_reason === 'full' ? 'bg-red-400' : 'bg-brand-500'}`}
                  style={{ width: `${ratio}%` }}
                />
              </div>
            )}
          </div>
        </div>
      </button>
    </li>
  );
}
