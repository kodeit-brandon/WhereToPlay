import { useEffect, useState } from 'react';
import BottomSheet from './BottomSheet';
import { EMPTY_CLUB_FILTER, FEE_OPTIONS, SKILL_OPTIONS, countClubFilter } from '../utils/clubFilter';
import { WEEKDAY_LABELS, WEEKDAY_ORDER } from '../utils/repeat';

const chip = (on) =>
  `h-10 rounded-xl text-sm font-semibold border transition-colors ${
    on ? 'bg-brand-500 text-white border-brand-500' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
  }`;

const toggle = (list, value) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

/**
 * 동호회 조건 고르기 시트 (탐색 화면). '적용하기'를 눌러야 검색에 반영된다.
 * value: { skills, days, feeMax } (utils/clubFilter.js), onApply(next)
 */
export default function ClubFilterSheet({ open, value, onApply, onClose }) {
  const [draft, setDraft] = useState(value);

  // 열 때마다 지금 적용된 조건에서 시작한다 (고르다 닫은 값은 버린다)
  useEffect(() => {
    if (open) setDraft(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <BottomSheet open={open} onClose={onClose} labelledBy="club-filter-title">
      <h2 id="club-filter-title" className="text-lg font-bold text-gray-900">
        동호회 조건
      </h2>
      <p className="mt-1 text-[13px] text-gray-500">조건에 모두 맞는 동호회가 있는 장소만 보여 드려요.</p>

      <h3 className="mt-5 text-sm font-bold text-gray-700">
        실력 <span className="font-medium text-gray-400">여러 개 선택</span>
      </h3>
      <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="실력">
        {SKILL_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={draft.skills.includes(o.value)}
            onClick={() => setDraft((d) => ({ ...d, skills: toggle(d.skills, o.value) }))}
            className={chip(draft.skills.includes(o.value))}
          >
            {o.label}
          </button>
        ))}
      </div>

      <h3 className="mt-5 text-sm font-bold text-gray-700">
        활동 요일 <span className="font-medium text-gray-400">하나라도 모이면 보여요</span>
      </h3>
      <div className="mt-2 grid grid-cols-7 gap-1.5" role="group" aria-label="활동 요일">
        {WEEKDAY_ORDER.map((d) => (
          <button
            key={d}
            type="button"
            aria-label={`${WEEKDAY_LABELS[d]}요일`}
            aria-pressed={draft.days.includes(d)}
            onClick={() => setDraft((prev) => ({ ...prev, days: toggle(prev.days, d) }))}
            className={chip(draft.days.includes(d))}
          >
            {WEEKDAY_LABELS[d]}
          </button>
        ))}
      </div>

      <h3 className="mt-5 text-sm font-bold text-gray-700">월 회비</h3>
      <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="월 회비">
        {FEE_OPTIONS.map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={draft.feeMax === o.value}
            onClick={() => setDraft((d) => ({ ...d, feeMax: o.value }))}
            className={chip(draft.feeMax === o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>

      <p className="mt-4 text-xs text-gray-400">실력이나 활동 요일을 적지 않은 동호회는 그 조건을 고르면 나오지 않아요.</p>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          disabled={countClubFilter(draft) === 0}
          onClick={() => setDraft(EMPTY_CLUB_FILTER)}
          className="h-12 px-5 rounded-xl border border-gray-200 text-[15px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
        >
          초기화
        </button>
        <button
          type="button"
          onClick={() => onApply(draft)}
          className="flex-1 h-12 rounded-xl bg-brand-500 text-white text-[15px] font-semibold hover:bg-brand-600 transition-colors"
        >
          적용하기
        </button>
      </div>
    </BottomSheet>
  );
}
