import { useNavigate } from 'react-router-dom';
import { Crown, LayoutGrid, UserPlus } from 'lucide-react';
import SportIcon, { sportTone } from './SportIcon';

// 고정 메뉴는 lucide 아이콘, 종목 칸은 SportIcon 라인 아이콘 (종목별 파스텔 배경 + 진한 선 색)
const SPECIAL = [
  { key: 'popular', label: '인기 동호회', Icon: Crown, bg: 'bg-amber-50 text-amber-500' },
  { key: 'guest', label: '게스트 모집', Icon: UserPlus, bg: 'bg-brand-50 text-brand-500' },
];
const GRID_SIZE = 12; // 4 x 3

/**
 * 메인 카테고리 그리드: 고정 메뉴 2개 + DB 종목(GET /api/sports, 노출 순서대로)
 * 종목이 많아 12칸을 넘으면 마지막 칸은 '전체 종목' (탐색 화면으로 이동)
 */
export function buildCategories(sports) {
  const room = GRID_SIZE - SPECIAL.length;
  const overflow = sports.length > room;
  const shown = overflow ? sports.slice(0, room - 1) : sports;
  const items = shown.map((sp) => {
    const tone = sportTone(sp.name);
    return { key: sp.name, label: sp.name, sport: sp.name, sports: [sp.name], bg: `${tone.bg} ${tone.fg}` };
  });
  if (overflow) items.push({ key: 'more', label: '전체 종목', Icon: LayoutGrid, bg: 'bg-gray-100 text-gray-500' });
  return [...SPECIAL, ...items];
}

export default function CategoryGrid({ categories, selected, onSelect }) {
  const navigate = useNavigate();
  return (
    <section className="mx-4 mt-4 bg-white rounded-2xl shadow-card px-2 py-4">
      <ul className="grid grid-cols-4 gap-y-4">
        {categories.map((c) => {
          const active = selected === c.key;
          return (
            <li key={c.key}>
              <button
                type="button"
                onClick={() => (c.key === 'more' ? navigate('/explore') : onSelect(active ? null : c.key))}
                className="w-full flex flex-col items-center gap-1.5 group"
              >
                <span
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center text-[28px] transition
                    ${c.bg} ${active ? 'ring-2 ring-brand-500 scale-105' : 'group-active:scale-95'}`}
                >
                  {c.Icon ? (
                    <c.Icon className="w-7 h-7" strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <SportIcon name={c.sport} className="w-7 h-7" />
                  )}
                </span>
                <span
                  className={`text-[13px] ${active ? 'text-brand-500 font-semibold' : 'text-gray-700 font-medium'}`}
                >
                  {c.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
