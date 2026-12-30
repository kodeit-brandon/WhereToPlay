import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import Avatar from './Avatar';
import { decideGuestApplication, fetchGuestApplications } from '../api/scheduleGuests';
import { errorMessage } from '../api/auth';

/**
 * 일정 바텀시트 안의 게스트 신청 관리 (회장·일정 관리 운영진 전용, 2026-12-20 급구 3차)
 * 승인 대기 신청을 불러와 승인·거절한다. 처리하면 onChanged() 로 일정 상세를 다시 받게 한다
 * (확정 인원·정원 마감 표시가 바뀌므로).
 *
 * Props: scheduleId, disabled(지난 일정 등 처리 불가), onChanged(message), onAuthError()
 */
export default function GuestApplications({ scheduleId, disabled, onChanged, onAuthError }) {
  const [apps, setApps] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  // keepError: 처리 실패 안내를 남긴 채 목록만 새로 받을 때
  const load = useCallback((keepError = false) => {
    if (!keepError) setError('');
    return fetchGuestApplications(scheduleId, 'pending')
      .then((res) => setApps(res.applications))
      .catch((err) => {
        if (err?.response?.status === 401) onAuthError?.();
        else setError(errorMessage(err, '게스트 신청 목록을 불러오지 못했어요.'));
        setApps([]);
      });
  }, [scheduleId, onAuthError]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (app, status) => {
    if (status === 'rejected' && !window.confirm(`${app.user.nickname}님의 참여 신청을 거절할까요? 거절하면 다시 신청할 수 없어요.`)) return;
    setBusyId(app.id);
    setError('');
    try {
      const res = await decideGuestApplication(scheduleId, app.id, status);
      setApps((list) => list.filter((a) => a.id !== app.id));
      onChanged?.(res.message);
    } catch (err) {
      if (err?.response?.status === 401) {
        onAuthError?.();
        return;
      }
      setError(errorMessage(err, '처리하지 못했어요. 다시 시도해 주세요.'));
      // 다른 운영진이 먼저 처리했거나 인원이 찬 경우: 목록을 새로 받는다
      if (err?.response?.status === 409) load(true);
    } finally {
      setBusyId(null);
    }
  };

  if (apps === null) return <div className="mt-3 h-14 bg-gray-100 rounded-2xl animate-pulse" />;

  return (
    <div className="mt-3">
      <p className="text-xs font-bold text-gray-500">승인 대기 {apps.length}명</p>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-500">
          {error}
        </p>
      )}
      {apps.length === 0 ? (
        <p className="mt-2 py-4 text-center text-sm text-gray-400 bg-gray-50 rounded-2xl">새 참여 신청이 없어요.</p>
      ) : (
        <ul className="mt-2 space-y-2" aria-label="게스트 신청 목록">
          {apps.map((a) => (
            <li key={a.id} className="flex items-center gap-3 p-3 rounded-2xl bg-white border border-gray-100">
              <Avatar src={a.user.profile_image} name={a.user.nickname} size="w-9 h-9 text-sm" />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-gray-900 truncate">{a.user.nickname}</span>
                {a.message && <span className="block text-xs text-gray-500 break-words">“{a.message}”</span>}
              </span>
              <button
                type="button"
                disabled={disabled || busyId !== null}
                onClick={() => decide(a, 'rejected')}
                aria-label={`${a.user.nickname} 거절`}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-600 enabled:hover:bg-gray-50 disabled:opacity-40"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                거절
              </button>
              <button
                type="button"
                disabled={disabled || busyId !== null}
                onClick={() => decide(a, 'approved')}
                aria-label={`${a.user.nickname} 승인`}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-brand-500 text-xs font-semibold text-white enabled:hover:bg-brand-600 disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                승인
              </button>
            </li>
          ))}
        </ul>
      )}
      {disabled && apps.length > 0 && (
        <p className="mt-2 text-xs text-gray-400">이미 시작했거나 지난 일정이라 신청을 처리할 수 없어요.</p>
      )}
    </div>
  );
}
