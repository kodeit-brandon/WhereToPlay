import { useNavigate } from 'react-router-dom';
import { House, Map, MessageCircle, UserRound, Users } from 'lucide-react';

// path가 없는 탭은 아직 화면이 없어서 눌러도 이동하지 않는다
const TABS = [
  { key: 'home', label: '홈', Icon: House, path: '/' },
  { key: 'search', label: '검색', Icon: Map, path: '/explore' },
  { key: 'meetups', label: '내 모임', Icon: Users, path: '/my-clubs' },
  { key: 'chat', label: '채팅', Icon: MessageCircle },
  // /my 는 로그인 안 된 경우 /login 으로 보내준다
  { key: 'my', label: '마이페이지', Icon: UserRound, path: '/my' },
];

/** 하단 탭바: 흰 배경 + 상단 얇은 경계선, 활성 #2563EB / 비활성 #94A3B8 */
export default function BottomNav({ active = 'home' }) {
  const navigate = useNavigate();

  return (
    <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 z-30 w-full max-w-[480px] bg-white border-t border-gray-200">
      <ul className="grid grid-cols-5 h-16 pb-[env(safe-area-inset-bottom)]">
        {TABS.map(({ key, label, Icon, path }) => {
          const isActive = key === active;
          return (
            <li key={key}>
              <button
                type="button"
                onClick={() => path && !isActive && navigate(path)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full h-full flex flex-col items-center justify-center gap-1 text-[11px] transition-colors
                  ${isActive ? 'text-brand-500 font-semibold' : 'text-gray-400 font-medium hover:text-gray-500'}`}
              >
                <Icon className="w-[22px] h-[22px]" strokeWidth={isActive ? 2.4 : 1.9} aria-hidden="true" />
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
