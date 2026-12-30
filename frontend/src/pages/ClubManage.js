import { useCallback, useEffect, useState } from 'react';
import { Activity, ChevronDown, ChevronRight, Lock, MessagesSquare, Pencil } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import Avatar from '../components/Avatar';
import ClubRolesSection from '../components/ClubRolesSection';
import ClubDangerZone from '../components/ClubDangerZone';
import {
  changeMemberRole,
  deleteClub,
  fetchClubMembers,
  fetchClubRoles,
  removeMember,
  transferPresident,
  updateClub,
  updateMemberStatus,
} from '../api/clubs';
import { fetchClubInquiries } from '../api/inquiries';
import { errorMessage } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { PRESIDENT_ROLE, roleBadgeClass } from '../utils/clubRoles';
import { SportIconTile } from '../components/SportIcon';

function formatDate(value) {
  if (!value) return '-';
  const d = new Date(`${value.replace(' ', 'T')}Z`); // DB의 UTC 문자열
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('ko-KR');
}

function PendingRow({ member, busy, onApprove, onReject }) {
  return (
    <li className="flex items-center gap-3 p-4">
      <Avatar src={member.profile_image} name={member.nickname} />
      <div className="flex-1 min-w-0">
        <p className="font-bold text-gray-900 truncate">{member.nickname}</p>
        <p className="text-xs text-gray-400 truncate">
          {member.bio ? `${member.bio} · ` : ''}신청 {formatDate(member.applied_at)}
        </p>
      </div>
      <div className="flex gap-1.5 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={() => onReject(member)}
          aria-label={`${member.nickname} 거절`}
          className="h-9 px-3.5 rounded-xl bg-gray-100 text-gray-700 text-sm font-semibold hover:bg-gray-200 transition enabled:active:scale-95 disabled:opacity-50"
        >
          거절
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onApprove(member)}
          aria-label={`${member.nickname} 승인`}
          className="h-9 px-3.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition enabled:active:scale-95 disabled:opacity-50"
        >
          승인
        </button>
      </div>
    </li>
  );
}

/**
 * 기존 회원 한 줄. 권한에 따라 컨트롤이 달라진다.
 * - 회장: (회장·본인 제외) 직책 드롭다운 + 내보내기
 * - 회원 관리 권한이 있는 운영진: 직책 없는 일반 회원만 내보내기
 */
function MemberRow({ member, myId, isPresident, canManageMembers, roles, busy, onChangeRole, onKick }) {
  const isSelf = member.user_id === myId;
  const isTargetPresident = member.role === PRESIDENT_ROLE;
  const canChangeRole = isPresident && !isTargetPresident && !isSelf;
  const canKick =
    canManageMembers && !isTargetPresident && !isSelf && (isPresident || !member.custom_role_name);
  const hasBadge = isTargetPresident || member.custom_role_name;

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Avatar src={member.profile_image} name={member.nickname} size="w-10 h-10 text-sm" />
      <div className="flex-1 min-w-0">
        <p className="flex items-center gap-1.5 min-w-0">
          <span className="font-bold text-gray-900 truncate">{member.nickname}</span>
          {isSelf && <span className="shrink-0 text-xs font-bold text-brand-600">(나)</span>}
          {hasBadge && (
            <span
              className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md ${roleBadgeClass(member.role, member.custom_role_name)}`}
            >
              {member.role_label}
            </span>
          )}
        </p>
        <p className="text-xs text-gray-400">가입 {formatDate(member.joined_at)}</p>
      </div>
      {(canChangeRole || canKick) && (
        <div className="flex items-center gap-1 shrink-0">
          {canChangeRole && (
            <select
              value={member.custom_role_id ?? ''}
              disabled={busy}
              onChange={(e) => onChangeRole(member, e.target.value === '' ? null : Number(e.target.value))}
              aria-label={`${member.nickname} 직책`}
              className="max-w-[112px] h-8 pl-2 pr-1 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-700 outline-none focus:border-brand-500 disabled:opacity-50"
            >
              <option value="">일반 회원</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          {canKick && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onKick(member)}
              aria-label={`${member.nickname} 내보내기`}
              className="h-8 px-2.5 rounded-lg border border-red-200 text-xs font-semibold text-red-500 hover:bg-red-50 disabled:opacity-50"
            >
              내보내기
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** 동호회 이름 / 한 줄 소개 수정 */
function ClubInfoForm({ club, onSaved }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(club.name);
  const [description, setDescription] = useState(club.description || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    const n = name.trim();
    const d = description.trim();
    if (n.length < 2 || n.length > 30) return setError('동호회 이름은 2~30자로 입력해 주세요.');
    if (!d || d.length > 60) return setError('한 줄 소개는 1~60자로 입력해 주세요.');
    setSaving(true);
    setError('');
    try {
      const res = await updateClub(club.id, { name: n, description: d });
      onSaved(res);
      setOpen(false);
    } catch (err) {
      setError(errorMessage(err, '저장하지 못했어요.'));
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  const field =
    'w-full h-12 px-4 rounded-xl bg-white text-[15px] text-gray-900 border border-gray-200 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10';

  return (
    <section className="mx-4 mt-3 bg-white rounded-2xl shadow-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-4 py-3.5 text-sm font-bold text-gray-700"
      >
        <span className="flex items-center gap-2">
          <Pencil className="w-4 h-4 text-gray-400" aria-hidden="true" />
          동호회 정보 수정
        </span>
        <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <form onSubmit={save} className="px-4 pb-4 space-y-3" aria-label="동호회 정보 수정">
          <label className="block">
            <span className="block mb-1 text-xs font-bold text-gray-500">동호회 이름</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} className={field} />
          </label>
          <div>
            <label className="block">
              <span className="block mb-1 text-xs font-bold text-gray-500">한 줄 소개</span>
              <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={60} className={field} />
            </label>
            <span className="block mt-1 text-right text-[11px] text-gray-400">{description.length}/60</span>
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={saving}
            className="w-full h-12 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-50"
          >
            {saving ? '저장 중…' : '저장하기'}
          </button>
        </form>
      )}
    </section>
  );
}

/** 받은 문의(가입 전 문의)로 가는 줄 + 답변이 필요한 수 */
function InquiriesLink({ clubId }) {
  const [needsReply, setNeedsReply] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // 수를 못 받아도 목록으로 가는 길은 남긴다
    fetchClubInquiries(clubId)
      .then((res) => !cancelled && setNeedsReply(res.needs_reply_count))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [clubId]);

  return (
    <Link
      to={`/clubs/${clubId}/inquiries`}
      className="mx-4 mt-3 flex items-center gap-2 px-4 py-3.5 bg-white rounded-2xl shadow-card text-sm font-bold text-gray-700 hover:bg-gray-50 transition-colors"
    >
      <MessagesSquare className="w-4 h-4 text-gray-400" aria-hidden="true" />
      <span className="flex-1">받은 문의</span>
      {needsReply > 0 && (
        <span className="px-2 py-0.5 rounded-full bg-red-500 text-[11px] font-bold text-white">답변 필요 {needsReply}</span>
      )}
      <ChevronRight className="w-4 h-4 text-gray-400" aria-hidden="true" />
    </Link>
  );
}

export default function ClubManage() {
  const { clubId } = useParams();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [data, setData] = useState(null);
  const [roles, setRoles] = useState([]); // 회장에게만 채워진다
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState('');

  const handleLoadError = useCallback(
    (err) => {
      if (err?.response?.status === 401) logout();
      else setError(errorMessage(err, '회원 목록을 불러오지 못했어요.'));
    },
    [logout]
  );

  // 회원 목록(+ 회장이면 직책 목록)을 함께 불러온다
  const load = useCallback(async () => {
    try {
      const res = await fetchClubMembers(clubId);
      const nextRoles = res.is_president ? await fetchClubRoles(clubId) : [];
      setData(res);
      setRoles(nextRoles);
      setError('');
    } catch (err) {
      handleLoadError(err);
    }
  }, [clubId, handleLoadError]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const changeStatus = async (member, status) => {
    setBusyId(member.user_id);
    try {
      const res = await updateMemberStatus(clubId, member.user_id, status);
      setData((d) => {
        const pending = d.pending.filter((p) => p.user_id !== member.user_id);
        const members = status === 'approved' ? [...d.members, res.member] : d.members;
        return { ...d, pending, members, club: { ...d.club, member_count: members.length } };
      });
      setToast(status === 'approved' ? `${member.nickname}님의 가입을 승인했어요 🎉` : `${member.nickname}님의 가입을 거절했어요.`);
    } catch (err) {
      if (err?.response?.status === 401) {
        logout();
        return;
      }
      window.alert(errorMessage(err, '처리하지 못했어요. 다시 시도해 주세요.'));
      // 다른 운영진이 먼저 처리했을 수 있으니 최신 상태로 다시 불러온다
      if (err?.response?.status === 409) load();
    } finally {
      setBusyId(null);
    }
  };

  const failWith = (err, fallback) => {
    if (err?.response?.status === 401) {
      logout();
      return;
    }
    window.alert(errorMessage(err, fallback));
    load(); // 다른 운영진이 먼저 처리했을 수 있으니 최신 상태로
  };

  // 회장: 드롭다운으로 바로 직책 부여/변경
  const onChangeRole = async (member, customRoleId) => {
    setBusyId(member.user_id);
    try {
      const res = await changeMemberRole(clubId, member.user_id, customRoleId);
      setData((d) => ({
        ...d,
        members: d.members.map((m) => (m.user_id === member.user_id ? { ...m, ...res.member } : m)),
      }));
      setToast(res.message);
      fetchClubRoles(clubId).then(setRoles).catch(() => {}); // 직책별 인원 수 갱신
    } catch (err) {
      failWith(err, '직책을 바꾸지 못했어요.');
    } finally {
      setBusyId(null);
    }
  };

  // 직책 추가·수정·삭제 후: 뱃지·드롭다운이 바뀌므로 회원 목록과 직책을 함께 새로 불러온다
  const onRolesChanged = async (message) => {
    await load();
    setToast(message);
  };

  const onTransfer = async (member) => {
    try {
      const res = await transferPresident(clubId, member.user_id);
      // 이제 일반 회원이라 관리 화면에 머물 수 없다 → 동호회 화면으로 (탈퇴 버튼이 보인다)
      navigate(`/clubs/${clubId}`, { replace: true, state: { toast: res.message } });
      return null;
    } catch (err) {
      if (err?.response?.status === 401) {
        logout();
        return null;
      }
      return errorMessage(err, '회장을 위임하지 못했어요.');
    }
  };

  const onDeleteClub = async () => {
    try {
      const res = await deleteClub(clubId);
      navigate('/my-clubs', { replace: true, state: { toast: res.message } });
      return null;
    } catch (err) {
      if (err?.response?.status === 401) {
        logout();
        return null;
      }
      return errorMessage(err, '동호회를 폐쇄하지 못했어요.');
    }
  };

  const onKick = async (member) => {
    if (!window.confirm(`${member.nickname}님을 동호회에서 내보낼까요?\n내보낸 회원은 다시 가입 신청을 할 수 없어요.`)) return;
    setBusyId(member.user_id);
    try {
      const res = await removeMember(clubId, member.user_id);
      setData((d) => {
        const members = d.members.filter((m) => m.user_id !== member.user_id);
        return { ...d, members, club: { ...d.club, member_count: members.length } };
      });
      setToast(res.message);
    } catch (err) {
      failWith(err, '내보내지 못했어요.');
    } finally {
      setBusyId(null);
    }
  };

  const onClubSaved = (res) => {
    setData((d) => ({ ...d, club: { ...d.club, ...res.club } }));
    setToast(res.message);
  };

  const onApprove = (member) => changeStatus(member, 'approved');
  const onReject = (member) => {
    if (window.confirm(`${member.nickname}님의 가입 신청을 거절하시겠습니까?`)) changeStatus(member, 'rejected');
  };

  const club = data?.club;

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="relative mx-auto max-w-[480px] min-h-screen bg-gray-50 pb-10 shadow-xl">
        <PageHeader title="동호회 관리" back fallback="/my-clubs" />

        {error && (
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
        )}

        {!error && !data && (
          <div className="px-4 mt-4 space-y-3 animate-pulse">
            <div className="h-24 bg-white rounded-2xl shadow-card" />
            <div className="h-40 bg-white rounded-2xl shadow-card" />
            <div className="h-56 bg-white rounded-2xl shadow-card" />
          </div>
        )}

        {data && (
          <>
            {/* 동호회 요약 */}
            <section className="mx-4 mt-4 p-4 bg-white rounded-2xl shadow-card flex items-center gap-3">
              <SportIconTile name={club.sport} className="w-14 h-14 rounded-xl" iconClassName="w-7 h-7" />
              <div className="flex-1 min-w-0">
                <p className="text-lg font-bold text-gray-900 truncate">{club.name}</p>
                <p className="text-xs text-gray-500 truncate">
                  {club.venue_name} · 회원 {club.member_count}
                  {club.max_members ? `/${club.max_members}` : ''}명
                </p>
              </div>
              <span
                className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md ${roleBadgeClass(data.my_role, data.my_custom_role?.name)}`}
              >
                {data.my_role_label}
              </span>
            </section>

            {/* 동호회 이름 / 소개 수정 (회장 또는 정보 관리 권한) */}
            {data.permissions.manage_club && <ClubInfoForm key={club.id} club={club} onSaved={onClubSaved} />}

            {/* 받은 문의 (회장 또는 회원 관리 권한) */}
            {data.permissions.manage_members && <InquiriesLink clubId={club.id} />}

            {/* 참석 통계 (회장 또는 일정·회원 관리 권한) */}
            {(data.permissions.manage_schedules || data.permissions.manage_members) && (
              <Link
                to={`/clubs/${club.id}/attendance`}
                className="mx-4 mt-3 flex items-center gap-2 px-4 py-3.5 bg-white rounded-2xl shadow-card text-sm font-bold text-gray-700 hover:bg-gray-50 transition-colors"
              >
                <Activity className="w-4 h-4 text-gray-400" aria-hidden="true" />
                <span className="flex-1">참석 통계</span>
                <ChevronRight className="w-4 h-4 text-gray-400" aria-hidden="true" />
              </Link>
            )}

            {/* 신규 가입 대기 (회장 또는 회원 관리 권한) */}
            {data.permissions.manage_members && (
              <section className="mx-4 mt-5">
                <h2 className="mb-3 flex items-center gap-1.5 text-[15px] font-bold text-gray-900">
                  신규 가입 대기
                  <span
                    className={`min-w-[22px] h-[22px] px-1.5 rounded-full text-[12px] flex items-center justify-center
                      ${data.pending.length ? 'bg-red-500 text-white' : 'bg-gray-200 text-gray-500'}`}
                  >
                    {data.pending.length}
                  </span>
                </h2>
                {data.pending.length > 0 ? (
                  <ul className="bg-white rounded-2xl shadow-card divide-y divide-gray-100">
                    {data.pending.map((m) => (
                      <PendingRow
                        key={m.user_id}
                        member={m}
                        busy={busyId === m.user_id}
                        onApprove={onApprove}
                        onReject={onReject}
                      />
                    ))}
                  </ul>
                ) : (
                  <div className="py-8 text-center bg-white rounded-2xl shadow-card text-sm text-gray-400">
                    새로운 가입 신청이 없어요 ✨
                  </div>
                )}
              </section>
            )}

            {/* 기존 회원 목록 */}
            <section className="mx-4 mt-6" aria-labelledby="club-members-title">
              <h2 id="club-members-title" className="mb-3 text-[15px] font-bold text-gray-900">
                기존 회원 목록 <span className="text-brand-600">{data.members.length}</span>
              </h2>
              <ul className="bg-white rounded-2xl shadow-card divide-y divide-gray-100">
                {data.members.map((m) => (
                  <MemberRow
                    key={m.user_id}
                    member={m}
                    myId={user?.id}
                    isPresident={data.is_president}
                    canManageMembers={data.permissions.manage_members}
                    roles={roles}
                    busy={busyId === m.user_id}
                    onChangeRole={onChangeRole}
                    onKick={onKick}
                  />
                ))}
              </ul>
            </section>

            {/* 회장 전용: 운영진 직책 설정 + 위험 구역 */}
            {data.is_president && (
              <>
                <ClubRolesSection clubId={club.id} roles={roles} onChanged={onRolesChanged} onError={failWith} />
                <ClubDangerZone
                  club={club}
                  candidates={data.members.filter((m) => m.role !== PRESIDENT_ROLE && m.user_id !== user?.id)}
                  onTransfer={onTransfer}
                  onDelete={onDeleteClub}
                />
              </>
            )}
          </>
        )}

        {toast && (
          <div
            role="status"
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-[448px]
                       px-4 py-3 rounded-xl bg-gray-900/90 text-white text-sm text-center shadow-lg"
          >
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
