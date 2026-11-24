import { Search } from 'lucide-react';

/** 관리자 표 공통 스타일 */
export function Table({ columns, children, label }) {
  return (
    <div className="bg-white rounded-2xl shadow-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm" aria-label={label}>
          <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 text-left">
            <tr>
              {columns.map((c) => (
                <th key={c.key || c.label} scope="col" className={`px-4 py-3 font-semibold whitespace-nowrap ${c.className || ''}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">{children}</tbody>
        </table>
      </div>
    </div>
  );
}

export function EmptyRow({ colSpan, children }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-14 text-center text-gray-400">
        {children}
      </td>
    </tr>
  );
}

export function SearchBox({ value, onChange, placeholder, label }) {
  return (
    <label className="relative block w-80">
      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="w-full h-10 pl-10 pr-4 rounded-xl bg-white border border-gray-200 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
      />
    </label>
  );
}
