import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';

/** 위험 구역 전용 확인창 (Escape·배경 클릭으로 닫힘, 진행 중에는 닫히지 않음) */
function ConfirmDialog({ id, title, children, confirmLabel, confirmDisabled, busy, onConfirm, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={() => !busy && onClose()} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="relative w-full max-w-[480px] sm:max-w-[400px] sm:mx-4 bg-white rounded-t-3xl sm:rounded-3xl px-6 pt-7 pb-6 shadow-2xl"
      >
        <h2 id={`${id}-title`} className="text-lg font-bold text-gray-900 text-center">
          {title}
        </h2>
        <div className="mt-3 text-sm text-gray-600">{children}</div>
        <div className="mt-6 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="flex-1 h-12 rounded-xl bg-gray-100 text-[15px] font-semibold text-gray-700 hover:bg-gray-200 disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="button"
            disabled={busy || confirmDisabled}
            onClick={onConfirm}
            className="flex-1 h-12 rounded-xl bg-red-500 text-[15px] font-semibold text-white transition enabled:hover:bg-red-600 disabled:opacity-40"
          >
            {busy ? '처리 중…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * 동호회 관리 화면 하단 위험 구역 (회장 전용)
 * - 회장 위임: 다른 승인 회원을 골라 회장을 넘긴다 (본인은 일반 회원이 됨)
 * - 동호회 폐쇄: 동호회 이름을 정확히 입력해야 삭제 버튼이 활성화된다
 * onTransfer(member) / onDelete() 는 Promise 를 반환하고, 실패 시 에러 메시지(string)를 resolve 한다.
 */
export default function ClubDangerZone({ club, candidates, onTransfer, onDelete }) {
  const [targetId, setTargetId] = useState('');
  const [dialog, setDialog] = useState(null); // 'transfer' | 'delete' | null
  const [confirmName, setConfirmName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const target = candidates.find((m) => String(m.user_id) === targetId);
  const close = () => {
    setDialog(null);
    setConfirmName('');
    setError('');
  };

  const run = async (fn) => {
    setBusy(true);
    setError('');
    const err = await fn();
    // 성공하면 부모가 화면을 떠나므로 상태를 건드리지 않는다
    if (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <section className="mx-4 mt-10" aria-labelledby="danger-zone-title">
      <h2 id="danger-zone-title" className="mb-3 flex items-center gap-1.5 text-[15px] font-bold text-red-600">
        <TriangleAlert className="w-4 h-4" aria-hidden="true" />
        위험 구역
      </h2>
      <div className="bg-white rounded-2xl shadow-card border border-red-100 divide-y divide-red-50">
        {/* 회장 위임 */}
        <div className="p-4">
          <p className="font-bold text-gray-900">회장 위임</p>
          <p className="mt-0.5 text-xs text-gray-500">
            위임하면 나는 일반 회원이 되고, 그 뒤에 동호회를 탈퇴할 수 있어요.
          </p>
          {candidates.length === 0 ? (
            <p className="mt-3 text-sm text-gray-400">위임할 수 있는 다른 회원이 없어요.</p>
          ) : (
            <div className="mt-3 flex gap-2">
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                aria-label="새 회장 선택"
                className="flex-1 min-w-0 px-3 h-11 rounded-xl bg-white text-sm text-gray-900 border border-gray-200 outline-none focus:border-brand-500"
              >
                <option value="">새 회장 선택</option>
                {candidates.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.nickname}
                    {m.custom_role_name ? ` (${m.custom_role_name})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!target}
                onClick={() => setDialog('transfer')}
                className="shrink-0 px-4 h-11 rounded-xl border border-red-200 text-sm font-bold text-red-500 enabled:hover:bg-red-50 disabled:opacity-40"
              >
                회장 위임
              </button>
            </div>
          )}
        </div>

        {/* 동호회 폐쇄 */}
        <div className="p-4 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="font-bold text-gray-900">동호회 폐쇄</p>
            <p className="mt-0.5 text-xs text-gray-500">일정·참석 투표·채팅·회원 정보가 모두 삭제되며 되돌릴 수 없어요.</p>
          </div>
          <button
            type="button"
            onClick={() => setDialog('delete')}
            className="shrink-0 px-4 h-11 rounded-xl bg-red-500 text-sm font-bold text-white hover:bg-red-600"
          >
            폐쇄하기
          </button>
        </div>
      </div>

      {dialog === 'transfer' && target && (
        <ConfirmDialog
          id="transfer-dialog"
          title="회장을 위임할까요?"
          confirmLabel="위임하기"
          busy={busy}
          onClose={close}
          onConfirm={() => run(() => onTransfer(target))}
        >
          <p className="text-center">
            <b className="text-gray-900">{target.nickname}</b>님이 <b className="text-gray-900">{club.name}</b>의 새 회장이 돼요.
            <br />
            나는 일반 회원으로 바뀌고 관리 권한이 모두 사라져요.
          </p>
          {error && (
            <p role="alert" className="mt-3 text-center text-red-600">
              {error}
            </p>
          )}
        </ConfirmDialog>
      )}

      {dialog === 'delete' && (
        <ConfirmDialog
          id="delete-dialog"
          title="동호회를 폐쇄할까요?"
          confirmLabel="영구 삭제"
          confirmDisabled={confirmName !== club.name}
          busy={busy}
          onClose={close}
          onConfirm={() => run(onDelete)}
        >
          <p>
            일정, 참석 투표, 회비 장부, 채팅, 회원·직책 정보가 <b className="text-red-600">모두 삭제</b>되며 되돌릴 수 없어요.
          </p>
          <label className="block mt-4">
            <span className="block mb-1 text-xs font-bold text-gray-500">
              확인을 위해 동호회 이름 <b className="text-gray-900 select-all">{club.name}</b> 을(를) 그대로 입력하세요
            </span>
            <input
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              aria-label="폐쇄할 동호회 이름 입력"
              autoComplete="off"
              className="w-full px-3 py-2.5 rounded-xl bg-white text-[15px] text-gray-900 border border-gray-200 outline-none focus:border-red-400 focus:ring-4 focus:ring-red-100"
            />
          </label>
          {error && (
            <p role="alert" className="mt-3 text-red-600">
              {error}
            </p>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}
