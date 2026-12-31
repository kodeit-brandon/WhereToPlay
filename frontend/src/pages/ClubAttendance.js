import { useEffect, useState } from 'react';
import { CalendarX2, Lock } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import Avatar from '../components/Avatar';
import PageHeader from '../components/PageHeader';
import { fetchClubAttendance, fetchScheduleAttendance } from '../api/clubs';
import { errorMessage } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { attendanceLines, scheduleAttendanceLines } from '../utils/attendance';
import { PRESIDENT_ROLE, roleBadgeClass } from '../utils/clubRoles';

const PERIODS = [
  { days: 30, label: '최근 30일' },
  { days: 90, label: '최근 90일' },
];
const VIEWS = [
  { key: 'members', label: '회원별', fetch: fetchClubAttendance },
  { key: 'schedules', label: '일정별', fetch: fetchScheduleAttendance },
];

function AttendanceRow({ member }) {
  const { count, rate, detail } = attendanceLines(member);
  const hasBadge = member.role === PRESIDENT_ROLE || member.custom_role_name;
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Avatar src={member.profile_image} name={member.nickname} size="w-10 h-10 text-sm" />
      <div className="flex-1 min-w-0">
        <p className="flex items-center gap-1.5 min-w-0">
          <span className="font-bold text-gray-900 truncate">{member.nickname}</span>
          {hasBadge && (
            <span
              className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md ${roleBadgeClass(member.role, member.custom_role_name)}`}
            >
              {member.role_label}
            </span>
          )}
        </p>
        <p className="text-xs text-gray-500">{detail}</p>
      </div>
      {rate !== null && (
        <div className="shrink-0 text-right">
          <p className="text-[15px] font-bold text-gray-900">{rate}</p>
          <p className="text-xs text-gray-500">{count}</p>
        </div>
      )}
    </li>
  );
}

function ScheduleRow({ schedule }) {
  const { when, joined, capacity, detail } = scheduleAttendanceLines(schedule);
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <div className="flex-1 min-w-0">
        <p className="font-bold text-gray-900 truncate">{schedule.title}</p>
        <p className="text-xs text-gray-500 truncate">{when}</p>
        <p className="mt-0.5 text-xs text-gray-500">{detail}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[15px] font-bold text-gray-900">{joined}</p>
        {capacity && <p className="text-xs text-gray-500">{capacity}</p>}
      </div>
    </li>
  );
}

/**
 * 참석 통계 (회장, 일정 관리·회원 관리 권한)
 *  - 회원별: 많이 참석한 회원이 먼저 / 일정별: 최근에 열린 일정이 먼저
 */
export default function ClubAttendance() {
  const { clubId } = useParams();
  const { logout } = useAuth();
  const [days, setDays] = useState(PERIODS[0].days);
  const [viewKey, setViewKey] = useState(VIEWS[0].key);
  // 어느 보기의 응답인지 함께 둔다. 보기를 막 바꾼 순간에 앞 보기의 응답을 그리지 않게 한다
  const [loaded, setLoaded] = useState(null); // { view, data }
  const [error, setError] = useState('');
  const data = loaded?.view === viewKey ? loaded.data : null;

  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    setError('');
    VIEWS.find((v) => v.key === viewKey)
      .fetch(clubId, days)
      .then((res) => !cancelled && setLoaded({ view: viewKey, data: res }))
      .catch((err) => {
        if (cancelled) return;
        if (err?.response?.status === 401) logout();
        else setError(errorMessage(err, '참석 통계를 불러오지 못했어요.'));
      });
    return () => {
      cancelled = true;
    };
  }, [clubId, days, viewKey, logout]);

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="mx-auto max-w-[480px] min-h-screen bg-gray-50 pb-10 shadow-xl">
        <PageHeader title="참석 통계" back fallback={`/clubs/${clubId}/manage`} />

        {error ? (
          <div className="px-4 py-20 text-center">
            <Lock className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-600">{error}</p>
            <Link
              to="/my-clubs"
              className="inline-flex items-center justify-center mt-5 h-11 px-5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
            >
              내 모임으로
            </Link>
          </div>
        ) : (
          <>
            <div className="mx-4 mt-4 grid grid-cols-2 p-1 rounded-xl bg-gray-100 text-sm font-semibold" role="group" aria-label="보기">
              {VIEWS.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  aria-pressed={viewKey === v.key}
                  onClick={() => setViewKey(v.key)}
                  className={`h-10 rounded-lg transition-colors ${
                    viewKey === v.key ? 'bg-white text-brand-600 shadow-sm' : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <div className="mx-4 mt-3 flex gap-2" role="group" aria-label="기간">
              {PERIODS.map((p) => (
                <button
                  key={p.days}
                  type="button"
                  aria-pressed={days === p.days}
                  onClick={() => setDays(p.days)}
                  className={`h-9 px-3.5 rounded-full text-sm font-semibold transition-colors ${
                    days === p.days ? 'bg-brand-500 text-white' : 'bg-white text-gray-600 shadow-card hover:bg-gray-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {!data && <div className="m-4 h-56 bg-white rounded-2xl shadow-card animate-pulse" />}

            {data && data.schedule_count === 0 && (
              <div className="m-4 py-12 px-4 text-center bg-white rounded-2xl shadow-card">
                <CalendarX2 className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
                <p className="mt-3 text-sm text-gray-600">최근 {data.days}일 동안 열린 일정이 없어요.</p>
                <p className="mt-1 text-[13px] text-gray-500">일정이 시작되면 참석 기록이 여기에 모여요.</p>
              </div>
            )}

            {data && data.schedule_count > 0 && viewKey === 'members' && (
              <>
                <p className="mx-4 mt-4 text-[13px] text-gray-500">
                  최근 {data.days}일 동안 일정이 <b className="text-gray-700">{data.schedule_count}번</b> 열렸어요. 회원마다
                  가입한 뒤에 열린 일정만 세고, 실제 출석이 아니라 &lsquo;참석&rsquo; 투표 기준이에요.
                </p>
                <ul className="m-4 mt-3 bg-white rounded-2xl shadow-card divide-y divide-gray-100" aria-label="회원별 참석">
                  {data.members.map((m) => (
                    <AttendanceRow key={m.user_id} member={m} />
                  ))}
                </ul>
              </>
            )}

            {data && data.schedule_count > 0 && viewKey === 'schedules' && (
              <>
                <p className="mx-4 mt-4 text-[13px] text-gray-500">
                  최근 {data.days}일 동안 일정이 <b className="text-gray-700">{data.schedule_count}번</b> 열렸고, 한 번에 평균{' '}
                  <b className="text-gray-700">{data.avg_attendance}명</b>이 참석했어요. 회원과 확정된 게스트를 합친 수이고, 실제
                  출석이 아니라 &lsquo;참석&rsquo; 투표 기준이에요.
                </p>
                <ul className="m-4 mt-3 bg-white rounded-2xl shadow-card divide-y divide-gray-100" aria-label="일정별 참석">
                  {data.schedules.map((s) => (
                    <ScheduleRow key={s.id} schedule={s} />
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
