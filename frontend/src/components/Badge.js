/**
 * 공통 뱃지: 작은 둥근 사각형 + (선택) lucide 아이콘
 *   <Badge icon={Flame} className="bg-red-50 text-red-500">정원 마감</Badge>
 * 색은 className 으로 정한다. 기본은 연한 블루(#EFF6FF) 배경 + 블루 글씨.
 */
export default function Badge({ icon: Icon, className = 'bg-brand-50 text-brand-600', children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md whitespace-nowrap ${className}`}
    >
      {Icon && <Icon className="w-3 h-3 shrink-0" strokeWidth={2.4} aria-hidden="true" />}
      {children}
    </span>
  );
}
