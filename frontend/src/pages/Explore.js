import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, MapPin, Search, SearchX, SlidersHorizontal, Users, X } from 'lucide-react';
import BottomNav from '../components/BottomNav';
import ClubFilterSheet from '../components/ClubFilterSheet';
import ExploreMap from '../components/ExploreMap';
import { searchVenues } from '../api/explore';
import { errorMessage } from '../api/auth';
import { useSports } from '../sports/sportsStore';
import SportIcon, { SportBadge, SportIconTile, sportTone } from '../components/SportIcon';
import { useUserLocation } from '../location/locationStore';
import { boundsAround, formatDistance, withDistance } from '../location/geo';
import { venueSports } from '../utils/venues';
import {
  EMPTY_CLUB_FILTER,
  clubConditionLine,
  clubFilterParams,
  clubFilterSummary,
  countClubFilter,
  readClubFilter,
} from '../utils/clubFilter';

/** 설정한 동네에서의 거리 (좌표가 없으면 표시 안 함) */
function Distance({ km, className = '' }) {
  if (km == null) return null;
  return <span className={`shrink-0 font-semibold text-brand-600 ${className}`}>{formatDistance(km)}</span>;
}

const DEBOUNCE_MS = 250;
// 지도가 영역을 알려 주기 전(또는 지도를 못 쓸 때) 쓸 기본 범위: 설정한 동네 반경
const FALLBACK_RADIUS_KM = 5;
const NAV_HEIGHT = 64; // 하단 탭바 높이(h-16)
const DRAG_THRESHOLD = 40; // 이만큼 끌면 시트를 펼치거나 접는다

const RECRUIT_CHIP = {
  recruiting: 'bg-brand-50 text-brand-600',
  closing_soon: 'bg-orange-50 text-orange-600',
  closed: 'bg-gray-100 text-gray-500',
};

/** 동호회를 눌렀을 때 갈 곳: 내 동호회면 상세, 아니면 장소 메뉴판(가입/문의) */
function clubLink(venueId, club) {
  return club.my_status === 'approved' ? `/clubs/${club.id}` : `/venues/${venueId}?club=${club.id}`;
}

function clubActionLabel(club) {
  if (club.my_status === 'approved') return '내 동호회';
  if (club.my_status === 'pending') return '승인 대기';
  if (club.recruit_status === 'closed') return '보기';
  return '가입/문의';
}


/* ---------------- 목록 카드 (바텀시트를 펼쳤을 때) ---------------- */
function VenueResultCard({ venue, onShowOnMap }) {
  return (
    <li className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
      <div className="flex items-start gap-3 p-4">
        <Link to={`/venues/${venue.id}`} className="flex-1 min-w-0 group">
          <h3 className="font-bold text-gray-900 truncate group-hover:text-brand-600">{venue.name}</h3>
          <div className="mt-1 flex items-center gap-1.5">
            {venueSports(venue).map((name) => (
              <SportBadge key={name} sport={name} />
            ))}
            <span className="text-xs text-gray-500">
              동호회 <b className="font-semibold text-gray-900">{venue.club_count}</b>개
            </span>
          </div>
          <p className="mt-1.5 flex items-center gap-1 text-xs text-gray-500">
            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <Distance km={venue.distance} />
            <span className="truncate">{venue.address}</span>
          </p>
        </Link>
        {onShowOnMap && (
          <button
            type="button"
            onClick={() => onShowOnMap(venue.id)}
            aria-label={`${venue.name} 지도에서 보기`}
            className="shrink-0 p-2 rounded-xl text-gray-500 hover:bg-gray-100 hover:text-brand-500"
          >
            <MapPin className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </div>
      {venue.clubs.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar px-4 pb-4 -mt-1">
          {venue.clubs.map((c) => (
            <Link
              key={c.id}
              to={clubLink(venue.id, c)}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-gray-100 text-xs font-semibold text-gray-700 hover:bg-brand-50 hover:text-brand-600"
            >
              {c.name}
              {c.my_status === 'approved' && <span className="ml-1 text-brand-500">✓</span>}
            </Link>
          ))}
        </div>
      )}
    </li>
  );
}

/* ---------------- 마커 클릭 시: 장소 요약 카드 ---------------- */
function VenueSummary({ venue, filtered, onClose }) {
  return (
    <section aria-label={`${venue.name} 요약`} className="flex flex-col min-h-0">
      <div className="flex items-start gap-3 px-5 pb-3">
        <SportIconTile name={venue.sport} className="w-12 h-12 rounded-xl" iconClassName="w-6 h-6" />
        <div className="flex-1 min-w-0">
          <h2 className="text-lg font-bold text-gray-900 truncate">{venue.name}</h2>
          <p className="mt-0.5 flex items-center gap-1 text-[13px] text-gray-500">
            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <Distance km={venue.distance} />
            <span className="truncate">{venue.address}</span>
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {venueSports(venue).map((name) => (
              <SportBadge key={name} sport={name} />
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="요약 닫기"
          className="shrink-0 p-1.5 -mr-1.5 rounded-xl text-gray-400 hover:bg-gray-100 hover:text-gray-600"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <div className="overflow-y-auto border-t border-gray-100">
        <p className="flex items-center gap-1.5 px-5 pt-3 pb-1 text-xs font-semibold text-gray-500">
          <Users className="w-3.5 h-3.5" aria-hidden="true" />
          {filtered ? '조건에 맞는 동호회' : '활동 중인 동호회'} {venue.clubs.length}개
        </p>
        {venue.clubs.length === 0 ? (
          <div className="px-5 pb-4 pt-1 text-sm text-gray-500">
            아직 이 장소에 동호회가 없어요.{' '}
            <Link to="/clubs/new" className="font-semibold text-brand-500 hover:text-brand-600">
              첫 동호회 만들기 ›
            </Link>
          </div>
        ) : (
          <ul className="px-3 pb-2" aria-label="이 장소의 동호회">
            {venue.clubs.map((c) => (
              <li key={c.id}>
                <Link
                  to={clubLink(venue.id, c)}
                  className="flex items-center gap-2 px-2 py-2.5 rounded-xl hover:bg-gray-50 active:bg-gray-100"
                >
                  <div className="flex-1 min-w-0">
                    <p className="flex items-center gap-1.5">
                      <span className="font-semibold text-[15px] text-gray-900 truncate">{c.name}</span>
                      <span className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${RECRUIT_CHIP[c.recruit_status]}`}>
                        {c.recruit_status_label}
                      </span>
                    </p>
                    <p className="text-xs text-gray-500 truncate">
                      회원 {c.member_count}
                      {c.max_members ? `/${c.max_members}` : ''}명{c.description ? ` · ${c.description}` : ''}
                    </p>
                    {clubConditionLine(c) && <p className="text-xs text-gray-500 truncate">{clubConditionLine(c)}</p>}
                  </div>
                  <span
                    className={`shrink-0 flex items-center text-xs font-semibold ${
                      c.my_status === 'approved' ? 'text-brand-500' : 'text-gray-500'
                    }`}
                  >
                    {clubActionLabel(c)}
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="px-5 pt-2 pb-4">
        <Link
          to={`/venues/${venue.id}`}
          className="flex items-center justify-center w-full h-12 rounded-xl bg-brand-500 text-white text-[15px] font-semibold hover:bg-brand-600 transition-colors"
        >
          장소 상세 보기
        </Link>
      </div>
    </section>
  );
}

/* ---------------- 탐색 화면: 풀스크린 지도 + 플로팅 검색 + 바텀시트 ---------------- */
export default function Explore() {
  const navigate = useNavigate();
  // 필터 / 시트 펼침 상태는 URL 에 둬서 동호회 화면에 갔다가 뒤로 와도 그대로 유지
  const [params, setParams] = useSearchParams();
  const sports = useSports(); // GET /api/sports (활성 종목)
  const sport = params.get('sport') || '전체';
  const q = params.get('q') || '';
  const expanded = params.get('view') === 'list'; // 바텀시트 펼침
  // 동호회 조건 (실력·활동 요일·월 회비)
  const clubFilter = readClubFilter(params);
  const filterCount = countClubFilter(clubFilter);
  const { skill, days, fee } = clubFilterParams(clubFilter);
  const [filterOpen, setFilterOpen] = useState(false);
  const closeFilter = useCallback(() => setFilterOpen(false), []);

  const [input, setInput] = useState(q);
  const [rawVenues, setVenues] = useState(null);
  // 설정한 동네 기준 가까운 순 + 거리(km)
  const userLocation = useUserLocation();
  const venues = useMemo(() => rawVenues && withDistance(rawVenues, userLocation), [rawVenues, userLocation]);
  // 지도에 보이는 영역 'swLat,swLng,neLat,neLng'. 지도가 알려 주기 전에는 동네 반경으로 시작한다.
  const fallbackBounds = useMemo(() => boundsAround(userLocation, FALLBACK_RADIUS_KM), [userLocation]);
  const [mapBounds, setMapBounds] = useState(null);
  const bounds = mapBounds || fallbackBounds;
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [dragY, setDragY] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  const reqSeq = useRef(0);
  const sheetRef = useRef(null);
  const drag = useRef({ startY: null, moved: false });

  const updateParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(params);
      Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      setParams(next, { replace: true });
    },
    [params, setParams]
  );
  const applyFilter = (next) => {
    setFilterOpen(false);
    updateParams(clubFilterParams(next));
  };
  const setExpanded = useCallback((open) => updateParams({ view: open ? 'list' : '' }), [updateParams]);

  // 입력이 멈추면(250ms) 검색어 반영 → 실시간 필터
  useEffect(() => {
    if (input.trim() === q) return undefined;
    const t = setTimeout(() => updateParams({ q: input.trim() }), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [input, q, updateParams]);

  // 필터나 지도 영역이 바뀔 때마다 서버 검색 (늦게 도착한 이전 응답은 무시)
  // - 검색어가 없으면 지도에 보이는 영역 안의 장소만 받는다
  // - 검색어가 있으면 전국에서 찾고(서버가 개수를 제한), 지도를 결과에 맞춘다
  // - 동호회 조건이 있으면 맞는 동호회가 있는 장소와 그 동호회만 받는다
  const requestBounds = q ? '' : bounds;
  useEffect(() => {
    const seq = ++reqSeq.current;
    setError('');
    searchVenues({ sport: sport === '전체' ? '' : sport, q, bounds: requestBounds, skill, days, feeMax: fee })
      .then(({ venues: list, truncated: cut }) => {
        if (seq !== reqSeq.current) return;
        setVenues(list);
        setTruncated(cut);
        setSelectedId((id) => (list.some((v) => v.id === id) ? id : null));
      })
      .catch((err) => seq === reqSeq.current && setError(errorMessage(err, '장소를 불러오지 못했어요.')));
  }, [sport, q, requestBounds, skill, days, fee]);

  const selected = venues?.find((v) => v.id === selectedId);
  const mode = selected ? 'summary' : expanded ? 'list' : 'peek';

  // 현재 위치 버튼을 시트 바로 위에 띄우기 위해 시트 높이를 잰다
  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return undefined;
    const measure = () => setSheetHeight(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode]);

  const selectVenue = (id) => {
    setSelectedId(id);
    if (id && expanded) setExpanded(false); // 마커를 누르면 목록 대신 요약 카드
  };

  /* ---- 핸들 클릭/드래그 ---- */
  const toggleSheet = () => {
    if (mode === 'summary') setSelectedId(null);
    else setExpanded(!expanded);
  };
  const onHandlePointerDown = (e) => {
    drag.current = { startY: e.clientY, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onHandlePointerMove = (e) => {
    if (drag.current.startY == null) return;
    const dy = e.clientY - drag.current.startY;
    if (Math.abs(dy) > 6) drag.current.moved = true;
    // 펼친 상태에서는 아래로만, 접힌 상태에서는 위로만 따라 움직인다
    setDragY(mode === 'list' ? Math.max(0, dy) : Math.min(0, dy));
  };
  const onHandlePointerUp = (e) => {
    const { startY, moved } = drag.current;
    drag.current.startY = null;
    setDragY(0);
    if (startY == null || !moved) return;
    const dy = e.clientY - startY;
    if (dy < -DRAG_THRESHOLD && mode !== 'list') {
      setSelectedId(null);
      setExpanded(true);
    } else if (dy > DRAG_THRESHOLD) {
      if (mode === 'summary') setSelectedId(null);
      else setExpanded(false);
    }
  };
  const onHandleClick = () => {
    if (drag.current.moved) {
      drag.current.moved = false; // 드래그 끝의 click 은 무시
      return;
    }
    toggleSheet();
  };

  const count = venues?.length ?? 0;
  const clubTotal = venues?.reduce((sum, v) => sum + v.clubs.length, 0) ?? 0;
  const foundTitle = filterCount
    ? `${q ? `'${q}' ` : ''}조건에 맞는 동호회 ${clubTotal}개`
    : q
      ? `'${q}' 검색 결과 ${count}곳`
      : `주변 구장 ${count}곳`;
  const sheetTitle = venues ? foundTitle : '장소를 찾는 중…';
  const handleLabel = mode === 'list' ? '목록 접기' : mode === 'summary' ? '요약 접기' : `${sheetTitle} 보기`;

  // 시트 높이: 접힘(핸들+제목) / 펼침(검색창 아래까지) / 요약(내용만큼, 최대 60%)
  const sheetSize = {
    peek: 'h-[92px]',
    list: 'h-[calc(100%-196px)]', // 검색창+칩(132px) + 탭바(64px) 아래까지
    summary: 'max-h-[62%]',
  }[mode];

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="relative mx-auto max-w-[480px] h-[100dvh] overflow-hidden bg-gray-100 shadow-xl">
        {/* 풀스크린 지도 (하단 탭바 위까지) */}
        <div className="absolute inset-x-0 top-0" style={{ bottom: NAV_HEIGHT }}>
          <ExploreMap
            venues={venues || []}
            selectedId={selectedId}
            onSelect={selectVenue}
            onFallback={() => setExpanded(true)}
            center={userLocation}
            fitToVenues={Boolean(q)}
            onBoundsChange={setMapBounds}
            locateBottom={mode === 'list' ? null : sheetHeight + 16}
            className="h-full w-full"
          />
        </div>

        {/* 상단 플로팅: 검색창 + 종목 칩 */}
        <header className="absolute inset-x-0 top-0 z-30 pt-3 pointer-events-none">
          <div className="px-4 pointer-events-auto">
            <label className="flex items-center gap-2.5 h-12 px-4 rounded-2xl bg-white shadow-float focus-within:ring-2 focus-within:ring-brand-500/40">
              <Search className="w-5 h-5 text-brand-500 shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && updateParams({ q: input.trim() })}
                placeholder="장소명·지역·동호회명 검색"
                aria-label="장소명·지역·동호회명 검색"
                className="flex-1 min-w-0 bg-transparent text-[15px] text-gray-900 placeholder-gray-400 outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {input && (
                <button
                  type="button"
                  onClick={() => setInput('')}
                  aria-label="검색어 지우기"
                  className="p-1 -mr-1 rounded-full text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </label>
          </div>

          <div className="mt-2.5 flex items-start gap-2 pl-4 pointer-events-auto">
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              aria-haspopup="dialog"
              aria-label={filterCount ? `동호회 조건 ${filterCount}개 적용 중` : '동호회 조건'}
              className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-[13px] font-semibold transition-colors shadow-float
                ${filterCount ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              조건{filterCount > 0 && ` ${filterCount}`}
            </button>
            <div className="flex-1 min-w-0 flex gap-2 overflow-x-auto no-scrollbar pr-4 pb-2" role="group" aria-label="종목 필터">
              {[{ name: '전체' }, ...sports].map((s) => {
                const on = sport === s.name;
                return (
                  <button
                    key={s.name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => updateParams({ sport: s.name === '전체' ? '' : s.name })}
                    className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[13px] font-semibold transition-colors shadow-float
                      ${on ? 'bg-brand-500 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
                  >
                    {s.name !== '전체' && (
                      <SportIcon name={s.name} className={`w-4 h-4 ${on ? '' : sportTone(s.name).fg}`} strokeWidth={2} />
                    )}
                    {s.name}
                  </button>
                );
              })}
            </div>
          </div>
          {error && (
            <p role="alert" className="mx-4 mt-1 px-4 py-3 rounded-xl bg-red-50 text-sm text-red-600 shadow-float pointer-events-auto">
              {error}
            </p>
          )}
        </header>

        {/* 하단 바텀시트 (서랍식) */}
        <div
          ref={sheetRef}
          className={`absolute inset-x-0 z-20 flex flex-col bg-white rounded-t-3xl shadow-sheet ${sheetSize}
            ${dragY ? '' : 'transition-[height,transform] duration-300 ease-out'}`}
          style={{ bottom: NAV_HEIGHT, transform: dragY ? `translateY(${dragY}px)` : undefined }}
        >
          <button
            type="button"
            onClick={onHandleClick}
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            aria-expanded={mode === 'list'}
            aria-label={handleLabel}
            className="shrink-0 w-full pt-2.5 pb-1 flex justify-center touch-none cursor-grab active:cursor-grabbing"
          >
            <span className="w-10 h-1.5 rounded-full bg-gray-300" aria-hidden="true" />
          </button>

          {mode === 'summary' ? (
            <VenueSummary venue={selected} filtered={filterCount > 0} onClose={() => setSelectedId(null)} />
          ) : (
            <>
              {/* 제목 영역도 누르면 펼침/접힘 (키보드는 위 핸들 버튼으로) */}
              {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
              <div onClick={() => setExpanded(!expanded)} className="shrink-0 px-5 pt-1 pb-3 cursor-pointer select-none">
                <p className="text-[17px] font-bold text-gray-900" aria-live="polite">
                  {sheetTitle}
                </p>
                <p className="text-xs text-gray-500 truncate">
                  {filterCount > 0 ? (
                    <b className="font-semibold text-brand-600">{clubFilterSummary(clubFilter)}</b>
                  ) : (
                    <>
                      <b className="font-semibold text-gray-700">{userLocation.label}</b> 기준 가까운 순
                    </>
                  )}
                  {mode === 'peek' && ' · 위로 올려 목록 보기'}
                </p>
                {truncated && (
                  <p className="mt-0.5 text-xs text-orange-600">
                    {q ? '결과가 많아 일부만 보여요. 검색어를 더 자세히 적어 보세요.' : '장소가 많아 일부만 보여요. 지도를 확대해 보세요.'}
                  </p>
                )}
              </div>

              {mode === 'list' && (
                <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-6">
                  {!venues && (
                    <ul className="space-y-3">
                      {[0, 1, 2].map((i) => (
                        <li key={i} className="h-28 bg-gray-100 rounded-2xl animate-pulse" />
                      ))}
                    </ul>
                  )}
                  {venues && venues.length === 0 && filterCount > 0 && (
                    <div className="py-14 text-center">
                      <SearchX className="mx-auto w-10 h-10 text-gray-300" aria-hidden="true" />
                      <p className="mt-3 text-sm text-gray-600">{q ? '' : '이 지역에는 '}조건에 맞는 동호회가 없어요.</p>
                      <p className="mt-1 text-xs text-gray-500">
                        {q ? '검색어나 조건을 줄여 보세요.' : '지도를 넓혀 보거나 조건을 줄여 보세요.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => applyFilter(EMPTY_CLUB_FILTER)}
                        className="mt-4 text-sm font-semibold text-brand-500 hover:text-brand-600"
                      >
                        조건 지우기
                      </button>
                    </div>
                  )}
                  {venues && venues.length === 0 && filterCount === 0 && (
                    <div className="py-14 text-center">
                      <SearchX className="mx-auto w-10 h-10 text-gray-300" aria-hidden="true" />
                      <p className="mt-3 text-sm text-gray-600">조건에 맞는 장소가 없어요.</p>
                      <button
                        type="button"
                        onClick={() => navigate('/clubs/new')}
                        className="mt-4 text-sm font-semibold text-brand-500 hover:text-brand-600"
                      >
                        찾는 곳이 없다면 직접 동호회를 만들어 보세요 ›
                      </button>
                    </div>
                  )}
                  {venues && venues.length > 0 && (
                    <ul className="space-y-3" aria-label="검색 결과">
                      {venues.map((v) => (
                        <VenueResultCard key={v.id} venue={v} onShowOnMap={selectVenue} />
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <BottomNav active="search" />
        <ClubFilterSheet open={filterOpen} value={clubFilter} onApply={applyFilter} onClose={closeFilter} />
      </div>
    </div>
  );
}
