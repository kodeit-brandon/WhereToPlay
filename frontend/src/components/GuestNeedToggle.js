import { useState } from 'react';
import { Minus, Plus, UserPlus } from 'lucide-react';
import { setGuestSlots } from '../api/scheduleGuests';
import { errorMessage } from '../api/auth';

/**
 * 일정 창에서 그 날짜만 '게스트 필요' 켜기·끄기 (회장·일정 관리 운영진, 2026-12-21)
 * 반복 일정은 게스트 없이 만들어지고, 사람이 모자란 날에만 여기서 켠다. 전체 수정 양식을 열지 않아도 된다.
 * 저장하면 onSaved(message) 로 일정 상세를 다시 받게 한다.
 *
 * Props: schedule, onSaved(message), onAuthError()
 */
export default function GuestNeedToggle({ schedule: s, onSaved, onAuthError }) {
  const guest = s.guest || { slots: null, approved: 0 };
  const on = guest.slots != null;
  const min = Math.max(1, guest.approved || 0);
  const max = Math.min(99, s.capacity || 99);
  const [editing, setEditing] = useState(false);
  const [count, setCount] = useState(on ? guest.slots : min);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (slots) => {
    setBusy(true);
    setError('');
    try {
      const res = await setGuestSlots(s.id, slots);
      setEditing(false);
      onSaved?.(res.message);
    } catch (err) {
      if (err?.response?.status === 401) {
        onAuthError?.();
        return;
      }
      setError(errorMessage(err, '바꾸지 못했어요. 다시 시도해 주세요.'));
    } finally {
      setBusy(false);
    }
  };

  const startEdit = () => {
    setCount(on ? guest.slots : min);
    setError('');
    setEditing(true);
  };

  const stepBtn = 'w-10 h-10 rounded-lg border border-gray-200 flex items-center justify-center text-gray-700 disabled:opacity-30';

  return (
    <div className="mt-3" data-testid="guest-need">
      {editing ? (
        <div className="p-3 rounded-2xl bg-orange-50/60 border border-orange-100">
          <p className="text-xs text-gray-600">이날 모자란 인원만큼 게스트를 받아요. 운영진이 승인해야 확정돼요.</p>
          <div className="mt-2 flex items-center gap-2">
            <span id={`guest-need-label-${s.id}`} className="text-sm font-bold text-gray-700 mr-auto">
              게스트 인원
            </span>
            <button type="button" className={stepBtn} aria-label="한 명 줄이기" disabled={busy || count <= min} onClick={() => setCount((c) => c - 1)}>
              <Minus className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="w-10 text-center text-lg font-bold text-gray-900" aria-labelledby={`guest-need-label-${s.id}`} data-testid="guest-need-count">
              {count}
            </span>
            <button type="button" className={stepBtn} aria-label="한 명 늘리기" disabled={busy || count >= max} onClick={() => setCount((c) => c + 1)}>
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={busy}
              className="h-10 rounded-lg border border-gray-200 bg-white text-sm font-semibold text-gray-700"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => save(count)}
              disabled={busy}
              className="h-10 rounded-lg bg-brand-500 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {on ? '인원 저장' : `${count}명 게스트 받기`}
            </button>
          </div>
        </div>
      ) : on ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={startEdit}
            className="flex-1 h-10 rounded-lg border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            인원 바꾸기
          </button>
          <button
            type="button"
            onClick={() => save(null)}
            disabled={busy}
            className="flex-1 h-10 rounded-lg border border-gray-200 text-sm font-semibold text-gray-500 hover:bg-gray-50 disabled:opacity-50"
          >
            게스트 필요 끄기
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={startEdit}
          className="w-full inline-flex items-center justify-center gap-1.5 h-11 rounded-xl border border-dashed border-orange-300 text-sm font-semibold text-orange-600 hover:bg-orange-50"
        >
          <UserPlus className="w-4 h-4" aria-hidden="true" />
          게스트 필요 켜기
        </button>
      )}
      {!editing && on && guest.approved > 0 && (
        <p className="mt-1.5 text-xs text-gray-400">꺼도 이미 확정된 게스트 {guest.approved}명은 그대로 참여해요.</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
