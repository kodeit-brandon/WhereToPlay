import { useEffect, useState } from 'react';
import { Plus, Settings, Users } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import BottomNav from '../components/BottomNav';
import PageHeader from '../components/PageHeader';
import { ChevronRightIcon } from '../components/Icons';
import { VenuePendingBadge } from '../components/VenuePendingNotice';
import { fetchMyClubs } from '../api/clubs';
import { errorMessage } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { roleBadgeClass } from '../utils/clubRoles';
import { SportIconTile } from '../components/SportIcon';

function ClubRow({ club }) {
  // 승인된 동호회는 일정 화면(상세), 승인 대기 중이면 동호회가 있는 장소 화면으로
  const to = club.my_status === 'approved' ? `/clubs/${club.id}` : `/venues/${club.venue.id}`;
  // 운영진이 처리할 일: 가입 대기 + 답변이 필요한 문의 (회원 관리 권한이 있을 때만 서버가 준다)
  const pending = club.pending_count || 0;
  const inquiries = club.inquiry_count || 0;
  const manageLabel = [
    `${club.name} 회원 관리`,
    pending > 0 && `가입 대기 ${pending}명`,
    inquiries > 0 && `답변할 문의 ${inquiries}개`,
  ].filter(Boolean).join(', ');
  return (
    <li className="flex items-center bg-white rounded-2xl shadow-card overflow-hidden">
      <Link to={to} className="flex-1 min-w-0 flex items-center gap-3 p-4 active:bg-gray-50 transition">
        <SportIconTile name={club.venue.sport} className="w-14 h-14 rounded-xl" iconClassName="w-7 h-7" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${roleBadgeClass(club.my_role, club.my_custom_role?.name)}`}>
              {club.my_role_label}
            </span>
            <VenuePendingBadge status={club.venue.status} />
            {club.my_status === 'pending' && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-orange-50 text-orange-600">
                승인 대기중
              </span>
            )}
          </div>
          <p className="mt-1 font-bold text-gray-900 truncate">{club.name}</p>
          <p className="text-xs text-gray-500 truncate">
            {club.venue.name} · 회원 {club.member_count}
            {club.max_members ? `/${club.max_members}` : ''}명
          </p>
        </div>
        {!club.can_manage && <ChevronRightIcon className="w-4 h-4 text-gray-400 shrink-0" />}
      </Link>

      {/* 회장·운영진: 관리 바로가기 (회원 관리 권한이 있으면 가입 대기 + 답변할 문의 수 표시) */}
      {club.can_manage && (
        <Link
          to={`/clubs/${club.id}/manage`}
          aria-label={manageLabel}
          className="relative self-stretch shrink-0 w-[72px] flex flex-col items-center justify-center gap-1
                     border-l border-gray-100 text-brand-500 text-xs font-semibold hover:bg-brand-50 active:bg-brand-50"
        >
          <Settings className="w-5 h-5" aria-hidden="true" />
          관리
          {pending + inquiries > 0 && (
            <span className="absolute top-3 right-3 min-w-[20px] h-5 px-1 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
              {pending + inquiries}
            </span>
          )}
        </Link>
      )}
    </li>
  );
}

function Section({ title, clubs }) {
  if (clubs.length === 0) return null;
  return (
    <section className="px-4 mt-5">
      <h2 className="mb-3 text-[15px] font-bold text-gray-900">
        {title} <span className="text-brand-600">{clubs.length}</span>
      </h2>
      <ul className="space-y-3">
        {clubs.map((c) => (
          <ClubRow key={c.id} club={c} />
        ))}
      </ul>
    </section>
  );
}

export default function MyClubs() {
  const { logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [clubs, setClubs] = useState(null);
  const [error, setError] = useState('');
  // 동호회 폐쇄 등 다른 화면에서 넘어온 안내 메시지 (한 번만 보여주고 history state 에서 지운다)
  const [toast, setToast] = useState(location.state?.toast || '');

  useEffect(() => {
    if (location.state?.toast) navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    fetchMyClubs()
      .then((list) => !cancelled && setClubs(list))
      .catch((err) => {
        if (cancelled) return;
        if (err?.response?.status === 401) logout(); // RequireAuth가 로그인 화면으로 보낸다
        else setError(errorMessage(err, '내 모임을 불러오지 못했어요.'));
      });
    return () => {
      cancelled = true;
    };
  }, [logout]);

  const managing = (clubs || []).filter((c) => c.can_manage);
  const joined = (clubs || []).filter((c) => !c.can_manage && c.my_status === 'approved');
  const waiting = (clubs || []).filter((c) => c.my_status === 'pending');

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="relative mx-auto max-w-[480px] min-h-screen bg-gray-50 pb-40 shadow-xl">
        <PageHeader title="내 모임" />

        {error && <div className="m-4 p-4 rounded-2xl bg-red-50 text-red-600 text-sm">{error}</div>}

        {!error && !clubs && (
          <div className="px-4 mt-5 space-y-3 animate-pulse">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[88px] bg-white rounded-2xl shadow-card" />
            ))}
          </div>
        )}

        {clubs && clubs.length === 0 && (
          <div className="mx-4 mt-10 py-12 text-center bg-white rounded-2xl shadow-card">
            <Users className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-600">아직 가입한 동호회가 없어요.</p>
            <div className="mt-5 flex justify-center gap-2">
              <Link to="/" className="inline-flex items-center h-11 px-5 rounded-xl bg-gray-100 text-gray-700 text-sm font-semibold hover:bg-gray-200">
                동호회 둘러보기
              </Link>
              <Link to="/clubs/new" className="inline-flex items-center h-11 px-5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600">
                직접 만들기
              </Link>
            </div>
          </div>
        )}

        {clubs && (
          <>
            <Section title="운영 중인 동호회" clubs={managing} />
            <Section title="가입한 동호회" clubs={joined} />
            <Section title="승인 대기 중" clubs={waiting} />
          </>
        )}

        {/* 새 동호회 만들기 FAB (하단 탭 위) */}
        <Link
          to="/clubs/new"
          className="fixed z-30 bottom-20 right-[max(1rem,calc(50vw-224px))] flex items-center gap-1.5 pl-4 pr-5 h-12
                     rounded-2xl bg-brand-500 text-white text-sm font-semibold shadow-float
                     transition active:scale-95 hover:bg-brand-600"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
          새 동호회 만들기
        </Link>

        {toast && (
          <div
            role="status"
            className="fixed bottom-36 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-[448px]
                       px-4 py-3 rounded-xl bg-gray-900/90 text-white text-sm text-center shadow-lg"
          >
            {toast}
          </div>
        )}

        <BottomNav active="meetups" />
      </div>
    </div>
  );
}
