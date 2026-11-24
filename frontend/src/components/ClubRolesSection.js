import { useState } from 'react';
import { Plus } from 'lucide-react';
import { createClubRole, deleteClubRole, updateClubRole } from '../api/clubs';
import { errorMessage } from '../api/auth';

export const ROLE_PERMISSIONS = [
  { key: 'can_manage_schedules', label: '일정 관리', short: '일정' },
  { key: 'can_manage_members', label: '회원 관리 (승인·강퇴)', short: '회원' },
  { key: 'can_manage_club', label: '동호회 정보 수정', short: '정보' },
];

const ROLE_NAME_MAX = 20;
const EMPTY_FORM = { name: '', can_manage_schedules: false, can_manage_members: false, can_manage_club: false };

const field =
  'w-full h-11 px-3 rounded-xl bg-white text-[15px] text-gray-900 border border-gray-200 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10';

/** 직책명 + 권한 체크박스 3종 (추가·수정 공용) */
function RoleForm({ idPrefix, initial, submitLabel, busy, onSubmit, onCancel, onDelete }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    const name = form.name.replace(/\s+/g, ' ').trim();
    if (!name || name.length > ROLE_NAME_MAX) return setError(`직책명은 1~${ROLE_NAME_MAX}자로 입력해 주세요.`);
    setError('');
    const err = await onSubmit({ ...form, name });
    if (err) setError(err);
    else if (!onCancel) setForm(EMPTY_FORM); // 추가 폼은 비워 둔다
    return undefined;
  };

  return (
    <form onSubmit={submit} className="space-y-2.5" aria-label={submitLabel}>
      <label className="block">
        <span className="block mb-1 text-xs font-bold text-gray-500">직책명</span>
        <input
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          maxLength={ROLE_NAME_MAX}
          placeholder="예: 경기이사"
          className={field}
        />
      </label>
      <fieldset>
        <legend className="mb-1 text-xs font-bold text-gray-500">권한</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {ROLE_PERMISSIONS.map((p) => (
            <label key={p.key} htmlFor={`${idPrefix}-${p.key}`} className="flex items-center gap-1.5 text-sm text-gray-700">
              <input
                id={`${idPrefix}-${p.key}`}
                type="checkbox"
                checked={form[p.key]}
                onChange={(e) => setForm((f) => ({ ...f, [p.key]: e.target.checked }))}
                className="w-4 h-4 accent-brand-500"
              />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-1.5">
        {onDelete && (
          <button
            type="button"
            disabled={busy}
            onClick={onDelete}
            className="px-3 h-10 rounded-xl border border-red-200 text-sm font-bold text-red-500 disabled:opacity-50"
          >
            삭제
          </button>
        )}
        <div className="flex-1" />
        {onCancel && (
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 h-10 rounded-xl bg-gray-100 text-sm font-bold text-gray-600 disabled:opacity-50"
          >
            취소
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="px-4 h-10 rounded-xl bg-brand-500 text-white text-sm font-bold disabled:opacity-50"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

function PermissionChips({ role }) {
  const on = ROLE_PERMISSIONS.filter((p) => role[p.key]);
  if (on.length === 0) return <span className="text-[11px] text-gray-400">권한 없음 (표시용 직책)</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {on.map((p) => (
        <span key={p.key} className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-brand-50 text-brand-600">
          {p.short}
        </span>
      ))}
    </span>
  );
}

/**
 * 운영진 직책 설정 (회장 전용)
 * roles 는 부모(ClubManage)가 들고 있고, 변경이 끝나면 onChanged(message) 로 알려 부모가 회원 목록과 함께 다시 불러온다.
 */
export default function ClubRolesSection({ clubId, roles, onChanged, onError }) {
  const [editingId, setEditingId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (fn, fallback) => {
    setBusy(true);
    try {
      const res = await fn();
      await onChanged(res.message);
      return null;
    } catch (err) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        onError(err);
        return null;
      }
      return errorMessage(err, fallback);
    } finally {
      setBusy(false);
    }
  };

  const onCreate = async (form) => {
    const err = await run(() => createClubRole(clubId, form), '직책을 추가하지 못했어요.');
    if (!err) setAdding(false);
    return err;
  };

  const onUpdate = (role) => async (form) => {
    const err = await run(() => updateClubRole(clubId, role.id, form), '직책을 수정하지 못했어요.');
    if (!err) setEditingId(null);
    return err;
  };

  const onDelete = (role) => async () => {
    const msg =
      role.member_count > 0
        ? `'${role.name}' 직책을 삭제할까요?\n이 직책을 맡은 ${role.member_count}명은 일반 회원으로 바뀌어요.`
        : `'${role.name}' 직책을 삭제할까요?`;
    if (!window.confirm(msg)) return;
    const err = await run(() => deleteClubRole(clubId, role.id), '직책을 삭제하지 못했어요.');
    if (err) window.alert(err);
    else setEditingId(null);
  };

  return (
    <section className="mx-4 mt-6" aria-labelledby="club-roles-title">
      <h2 id="club-roles-title" className="mb-1 text-[15px] font-bold text-gray-900">
        운영진 직책 설정 <span className="text-brand-600">{roles.length}</span>
      </h2>
      <p className="mb-3 text-xs text-gray-500">직책을 만들고 권한을 정한 뒤, 아래 회원 목록에서 회원에게 부여하세요.</p>

      <ul className="bg-white rounded-2xl shadow-card divide-y divide-gray-100">
        {roles.length === 0 && <li className="py-6 text-center text-sm text-gray-400">아직 만든 직책이 없어요.</li>}
        {roles.map((role) => (
          <li key={role.id} className="px-4 py-3">
            {editingId === role.id ? (
              <RoleForm
                idPrefix={`role-${role.id}`}
                initial={{
                  name: role.name,
                  can_manage_schedules: role.can_manage_schedules,
                  can_manage_members: role.can_manage_members,
                  can_manage_club: role.can_manage_club,
                }}
                submitLabel="저장"
                busy={busy}
                onSubmit={onUpdate(role)}
                onCancel={() => setEditingId(null)}
                onDelete={onDelete(role)}
              />
            ) : (
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-violet-100 text-violet-700">
                      {role.name}
                    </span>
                    <span className="text-xs text-gray-400">{role.member_count}명</span>
                  </p>
                  <div className="mt-1.5">
                    <PermissionChips role={role} />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAdding(false);
                    setEditingId(role.id);
                  }}
                  aria-label={`${role.name} 직책 수정`}
                  className="shrink-0 px-3 py-1.5 rounded-full border border-gray-200 text-xs font-bold text-gray-600 disabled:opacity-50"
                >
                  수정
                </button>
              </div>
            )}
          </li>
        ))}
        <li className="px-4 py-3">
          {adding ? (
            <RoleForm
              idPrefix="role-new"
              initial={EMPTY_FORM}
              submitLabel="직책 추가"
              busy={busy}
              onSubmit={onCreate}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setAdding(true);
              }}
              className="w-full inline-flex items-center justify-center gap-1 py-1.5 text-sm font-semibold text-brand-500 hover:text-brand-600"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />새 직책 추가
            </button>
          )}
        </li>
      </ul>
    </section>
  );
}
