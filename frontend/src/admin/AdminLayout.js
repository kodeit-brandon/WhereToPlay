import { useCallback, useEffect, useMemo, useState } from 'react';
import { LayoutDashboard, LogOut, MapPin, MapPinned, Trophy, UserCog, UsersRound } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { AdminContext } from './AdminContext';
import { fetchAdminStats } from '../api/admin';
import { useAuth } from '../auth/AuthContext';

const NAV = [
  { to: '/admin', end: true, Icon: LayoutDashboard, label: '대시보드' },
  { to: '/admin/venues', Icon: MapPinned, label: '장소 검수·관리', badge: 'pending' },
  { to: '/admin/clubs', Icon: UsersRound, label: '동호회 관리' },
  { to: '/admin/users', Icon: UserCog, label: '회원 관리' },
  { to: '/admin/sports', Icon: Trophy, label: '종목 관리' },
];

/**
 * /admin/* 전용 PC 레이아웃 (모바일 480px 제한 없음)
 * 좌측 고정 사이드바 + 우측 메인 컨텐츠
 */
export default function AdminLayout() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);

  const refreshStats = useCallback(() => {
    fetchAdminStats()
      .then(setStats)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshStats();
  }, [refreshStats]);

  const ctx = useMemo(() => ({ stats, refreshStats }), [stats, refreshStats]);

  return (
    <AdminContext.Provider value={ctx}>
      <div className="min-h-screen bg-gray-50 text-gray-900">
        {/* 사이드바: 다크 네이비 + 블루 활성 메뉴 */}
        <aside className="fixed inset-y-0 left-0 w-64 bg-navy text-gray-400 flex flex-col">
          <div className="flex items-center gap-3 px-5 h-16 border-b border-white/[0.06]">
            <span className="w-9 h-9 rounded-xl bg-brand-500 flex items-center justify-center" aria-hidden>
              <MapPin className="w-5 h-5 text-white" strokeWidth={2.4} />
            </span>
            <div>
              <p className="text-[15px] font-bold text-white leading-tight">WhereToPlay</p>
              <p className="text-[10px] font-semibold text-gray-500 tracking-[0.12em]">SUPER ADMIN</p>
            </div>
          </div>

          <nav className="flex-1 px-3 py-5 space-y-1" aria-label="관리자 메뉴">
            <p className="px-3 pb-2 text-[11px] font-semibold text-gray-500 tracking-wider">MENU</p>
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `relative flex items-center gap-3 h-10 px-3 rounded-xl text-sm font-medium transition-colors
                   ${isActive ? 'bg-brand-500 text-white shadow-[0_4px_12px_rgba(37,99,235,0.35)]' : 'hover:bg-white/[0.06] hover:text-white'}`
                }
              >
                <n.Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                <span className="flex-1">{n.label}</span>
                {n.badge === 'pending' && stats?.venues.pending > 0 && (
                  <span
                    className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-amber-400 text-gray-900 text-[11px] font-bold flex items-center justify-center"
                    aria-label={`승인 대기 ${stats.venues.pending}건`}
                  >
                    {stats.venues.pending}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="px-3 py-4 border-t border-white/[0.06] space-y-2">
            <div className="flex items-center gap-3 px-3 py-2">
              <span className="w-8 h-8 rounded-full bg-white/10 text-white text-xs font-semibold flex items-center justify-center" aria-hidden>
                {user?.nickname?.[0] || 'A'}
              </span>
              <div className="min-w-0 text-xs">
                <p className="font-semibold text-white truncate">{user?.nickname}</p>
                <p className="text-gray-500 truncate">{user?.email}</p>
              </div>
            </div>
            <Link
              to="/"
              className="flex items-center gap-3 h-10 px-3 rounded-xl text-sm font-medium hover:bg-white/[0.06] hover:text-white transition-colors"
            >
              <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
              서비스로 돌아가기
            </Link>
          </div>
        </aside>

        {/* 메인 */}
        <main className="ml-64 min-h-screen">
          <div className="max-w-[1400px] mx-auto px-8 py-8">
            <Outlet />
          </div>
        </main>
      </div>
    </AdminContext.Provider>
  );
}

/** 관리자 화면 공통 페이지 제목 */
export function AdminPageHeader({ title, description, actions }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export const VENUE_STATUS_META = {
  pending: { label: '승인 대기', className: 'bg-amber-100 text-amber-800' },
  approved: { label: '승인됨', className: 'bg-brand-50 text-brand-600' },
  rejected: { label: '반려됨', className: 'bg-red-100 text-red-700' },
};

export function VenueStatusBadge({ status }) {
  const meta = VENUE_STATUS_META[status] || { label: status, className: 'bg-gray-100 text-gray-600' };
  return <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-md ${meta.className}`}>{meta.label}</span>;
}

/** SQLite UTC 문자열 → 'YYYY. M. D.' */
export function formatAdminDate(value, withTime = false) {
  if (!value) return '-';
  const d = new Date(`${value.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return value;
  return withTime ? d.toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : d.toLocaleDateString('ko-KR');
}
