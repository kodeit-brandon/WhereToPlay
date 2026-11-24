import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChevronDown, Search } from 'lucide-react';
import LocationSheet from './LocationSheet';
import { useUserLocation } from '../location/locationStore';

export default function TopBar() {
  const location = useUserLocation();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <>
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-gray-200">
        <div className="flex items-center justify-between h-14 px-3">
          <button type="button" aria-label="알림" className="relative p-2 rounded-xl text-gray-900 hover:bg-gray-100">
            <Bell className="w-[22px] h-[22px]" aria-hidden="true" />
            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white" />
          </button>

          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            title="동네 설정"
            className="flex items-center gap-1 min-w-0 max-w-[60%] px-2 py-1 rounded-xl text-[17px] font-bold text-gray-900 hover:bg-gray-100"
          >
            <span className="truncate">{location.label}</span>
            <ChevronDown className="w-4 h-4 shrink-0 text-gray-500" aria-hidden="true" />
            <span className="sr-only">동네 설정</span>
          </button>

          <Link to="/explore" aria-label="장소·동호회 검색" className="p-2 rounded-xl text-gray-900 hover:bg-gray-100">
            <Search className="w-[22px] h-[22px]" aria-hidden="true" />
          </Link>
        </div>
      </header>

      {/* header 의 backdrop-blur 는 fixed 자식의 기준이 되므로 시트·토스트는 header 밖에 둔다 */}
      {sheetOpen && (
        <LocationSheet
          open
          onClose={() => setSheetOpen(false)}
          onSaved={(loc) => setToast(`'${loc.label}'(으)로 동네를 바꿨어요`)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-[448px]
                     px-4 py-3 rounded-xl bg-gray-900/90 text-white text-sm text-center shadow-lg"
        >
          {toast}
        </div>
      )}
    </>
  );
}
