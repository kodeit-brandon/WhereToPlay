import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CircleAlert, Loader2, LocateFixed, MapPin, Search, SearchX, X } from 'lucide-react';
import BottomSheet from './BottomSheet';
import { setUserLocation, useUserLocation } from '../location/locationStore';
import { getCurrentPosition, regionFromCoords, searchRegions } from '../location/geo';

const DEBOUNCE_MS = 300;

const GPS_ERRORS = {
  DENIED: '위치 권한이 꺼져 있어요. 브라우저 설정에서 위치 권한을 허용하거나, 아래에서 동네 이름으로 검색해 주세요.',
  UNAVAILABLE: '지금은 현재 위치를 확인할 수 없어요. 잠시 후 다시 시도하거나 동네 이름으로 검색해 주세요.',
  TIMEOUT: '위치를 확인하는 데 시간이 너무 오래 걸려요. 다시 시도해 주세요.',
  UNSUPPORTED: '이 브라우저는 위치 기능을 지원하지 않아요. 동네 이름으로 검색해 주세요.',
  REGION_NOT_FOUND: '이 위치의 동네 이름을 찾지 못했어요. 동네 이름으로 검색해 주세요.',
};
const KAKAO_ERROR = '카카오맵을 불러오지 못해 동네 검색을 할 수 없어요. 잠시 후 다시 시도해 주세요.';

/**
 * 동네(위치) 설정 바텀시트
 * - 현재 위치로 설정: Geolocation → 카카오 coord2RegionCode → '구 + 동'
 * - 동네 이름으로 검색: 카카오 addressSearch(없으면 Places) → 후보 클릭 시 저장
 * 저장되면 onSaved(location) 후 닫힌다.
 */
export default function LocationSheet({ open, onClose, onSaved }) {
  const current = useUserLocation();
  const [gpsState, setGpsState] = useState('idle'); // idle | locating
  const [gpsError, setGpsError] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState({ status: 'idle', results: [], error: '' }); // idle | searching | done | error
  const [savingKey, setSavingKey] = useState(null);
  const seq = useRef(0);
  const inputRef = useRef(null);

  const save = (loc, source) => {
    const saved = setUserLocation({ ...loc, source });
    onSaved?.(saved);
    onClose();
  };

  /* ---- 현재 위치로 설정 ---- */
  const locateMe = async () => {
    setGpsError('');
    setGpsState('locating');
    let coords;
    try {
      coords = await getCurrentPosition();
    } catch (err) {
      setGpsState('idle');
      setGpsError(GPS_ERRORS[err.code] || GPS_ERRORS.UNAVAILABLE);
      return;
    }
    try {
      save(await regionFromCoords(coords.lat, coords.lng), 'gps');
    } catch (err) {
      setGpsState('idle');
      if (err.message === 'KAKAO_UNAVAILABLE') {
        // 동네 이름은 못 구했어도 좌표는 정확하므로 거리 계산에는 쓸 수 있게 저장
        save({ label: '현재 위치', ...coords }, 'gps');
      } else {
        setGpsError(GPS_ERRORS.REGION_NOT_FOUND);
      }
    }
  };

  /* ---- 동네 검색 (입력이 멈추면 자동, Enter 는 즉시) ---- */
  const runSearch = useCallback(async (text) => {
    const q = text.trim();
    const mySeq = ++seq.current;
    if (!q) {
      setSearch({ status: 'idle', results: [], error: '' });
      return;
    }
    setSearch((s) => ({ ...s, status: 'searching', error: '' }));
    try {
      const results = await searchRegions(q);
      if (mySeq === seq.current) setSearch({ status: 'done', results, error: '' });
    } catch {
      if (mySeq === seq.current) setSearch({ status: 'error', results: [], error: KAKAO_ERROR });
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => runSearch(query), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query, runSearch]);

  const pick = async (r) => {
    if (savingKey) return;
    if (!r.needsRegion) {
      save(r, 'search');
      return;
    }
    // 장소(예: 잠실역) 결과는 좌표로 '구 + 동'을 다시 구한다
    setSavingKey(r.key);
    try {
      save(await regionFromCoords(r.lat, r.lng), 'search');
    } catch {
      save(r, 'search');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} labelledBy="location-sheet-title">
      <div className="flex items-center justify-between">
        <h2 id="location-sheet-title" className="text-lg font-bold text-gray-900">
          동네 설정
        </h2>
        <button type="button" onClick={onClose} aria-label="동네 설정 닫기" className="p-1.5 -mr-1.5 rounded-xl text-gray-400 hover:bg-gray-100">
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1 flex items-center gap-1 text-[13px] text-gray-500">
        <MapPin className="w-3.5 h-3.5 text-brand-500" aria-hidden="true" />
        지금 설정: <b className="font-semibold text-gray-800">{current.label}</b>
      </p>

      {/* 현재 위치로 설정 */}
      <button
        type="button"
        onClick={locateMe}
        disabled={gpsState === 'locating'}
        className="mt-4 w-full h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-50 text-brand-600
                   text-[15px] font-semibold hover:bg-brand-100 active:scale-[0.99] transition disabled:opacity-70"
      >
        {gpsState === 'locating' ? (
          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
        ) : (
          <LocateFixed className="w-5 h-5" aria-hidden="true" />
        )}
        {gpsState === 'locating' ? '현재 위치를 찾는 중…' : '현재 위치로 설정'}
      </button>
      {gpsError && (
        <p role="alert" className="mt-2 flex gap-1.5 px-3 py-2.5 rounded-xl bg-orange-50 text-[13px] leading-snug text-orange-700">
          <CircleAlert className="w-4 h-4 mt-px shrink-0" aria-hidden="true" />
          {gpsError}
        </p>
      )}

      {/* 동네 이름으로 검색 */}
      <div className="mt-5">
        <label className="flex items-center gap-2 h-12 px-4 rounded-xl bg-gray-100 focus-within:ring-2 focus-within:ring-brand-500/40">
          <Search className="w-5 h-5 text-gray-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && runSearch(query)}
            placeholder="동·구 이름이나 주소 (예: 역삼동)"
            aria-label="동네 이름으로 검색"
            className="flex-1 min-w-0 bg-transparent text-[15px] text-gray-900 placeholder-gray-400 outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="검색어 지우기"
              className="p-1 -mr-1 rounded-full text-gray-400 hover:text-gray-600"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </label>

        <div className="mt-2 min-h-[120px]" aria-live="polite">
          {search.status === 'searching' && (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-gray-500">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              검색 중…
            </p>
          )}
          {search.status === 'error' && (
            <p role="alert" className="py-6 text-center text-sm text-red-600">
              {search.error}
            </p>
          )}
          {search.status === 'done' && search.results.length === 0 && (
            <div className="py-8 text-center">
              <SearchX className="mx-auto w-8 h-8 text-gray-300" aria-hidden="true" />
              <p className="mt-2 text-sm text-gray-500">
                &apos;{query.trim()}&apos;에 해당하는 동네를 찾지 못했어요.
              </p>
            </div>
          )}
          {search.status === 'done' && search.results.length > 0 && (
            <ul aria-label="동네 검색 결과" className="divide-y divide-gray-100">
              {search.results.map((r) => {
                const selected = r.label === current.label;
                return (
                  <li key={r.key}>
                    <button
                      type="button"
                      onClick={() => pick(r)}
                      disabled={Boolean(savingKey)}
                      className="w-full flex items-center gap-3 px-1 py-3 text-left rounded-xl hover:bg-gray-50 active:bg-gray-100 disabled:opacity-60"
                    >
                      <MapPin className="w-5 h-5 shrink-0 text-gray-400" aria-hidden="true" />
                      <span className="flex-1 min-w-0">
                        <span className="block font-semibold text-[15px] text-gray-900 truncate">{r.label}</span>
                        {r.address && r.address !== r.label && (
                          <span className="block text-xs text-gray-500 truncate">{r.address}</span>
                        )}
                      </span>
                      {savingKey === r.key ? (
                        <Loader2 className="w-4 h-4 animate-spin text-gray-400" aria-hidden="true" />
                      ) : (
                        selected && <Check className="w-4 h-4 text-brand-500" aria-label="현재 설정" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {search.status === 'idle' && (
            <p className="py-6 text-center text-xs text-gray-400">
              설정한 동네를 기준으로 가까운 운동 장소를 보여 드려요.
            </p>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
