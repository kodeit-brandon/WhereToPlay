import { useState } from 'react';
import { X } from 'lucide-react';
import Avatar from './Avatar';
import { removeGuest } from '../api/scheduleGuests';
import { errorMessage } from '../api/auth';

/**
 * 일정 창의 확정된 게스트 명단. 운영진(canRemove)에게는 이름 옆에 확정 취소 버튼이 보인다 (2027-01-02)
 * 잘못 승인했거나 사람이 다 차서 게스트가 필요 없어졌을 때 쓴다. 취소하면 그 자리는 다시 비고, 그 사람은 이 일정에 다시 신청할 수 없다.
 * 처리하면 onChanged(message) 로 일정 상세를 다시 받게 한다.
 *
 * Props: scheduleId, guests: [{ guest_id, user_id, nickname, profile_image }], canRemove, onChanged(message), onAuthError()
 */
export default function ConfirmedGuests({ scheduleId, guests, canRemove, onChanged, onAuthError }) {
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const remove = async (g) => {
    const ok = window.confirm(
      `${g.nickname}님의 게스트 확정을 취소할까요? 이 일정에 다시 신청할 수 없어요. 아직 앱 알림이 없어서 ${g.nickname}님은 앱을 열어야 알 수 있어요.`
    );
    if (!ok) return;
    setBusyId(g.guest_id);
    setError('');
    try {
      const res = await removeGuest(scheduleId, g.guest_id);
      onChanged?.(res.message);
    } catch (err) {
      if (err?.response?.status === 401) {
        onAuthError?.();
        return;
      }
      const message = errorMessage(err, '취소하지 못했어요. 다시 시도해 주세요.');
      // 그사이 본인이나 다른 운영진이 먼저 취소한 경우: 명단을 새로 받는다. 명단이 비면 이 칸이 사라지므로 안내는 부모에게 맡긴다
      if (err?.response?.status === 409) onChanged?.(message);
      else setError(message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="게스트 목록">
        {guests.map((g) => (
          <li
            key={g.user_id}
            className={`flex items-center gap-1.5 pl-1 py-1 rounded-full bg-orange-50 ${canRemove ? 'pr-1' : 'pr-3'}`}
          >
            <Avatar src={g.profile_image} name={g.nickname} size="w-7 h-7 text-xs" />
            <span className="text-sm font-bold text-orange-600">{g.nickname}</span>
            {canRemove && (
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => remove(g)}
                aria-label={`${g.nickname} 확정 취소`}
                className="w-7 h-7 rounded-full flex items-center justify-center text-orange-400 enabled:hover:bg-orange-100 disabled:opacity-40"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-500">
          {error}
        </p>
      )}
    </>
  );
}
