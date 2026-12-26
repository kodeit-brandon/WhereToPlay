import { useEffect, useRef, useState } from 'react';
import { List, LocateFixed, Loader2, MapPinOff } from 'lucide-react';
import { sportIconMarkup, sportTone } from './SportIcon';
import { formatBounds } from '../location/geo';

const DEFAULT_CENTER = { lat: 37.5133, lng: 127.1001 }; // 잠실
const NEIGHBORHOOD_LEVEL = 6; // 설정한 동네 중심으로 볼 때의 확대 수준
const LOAD_TIMEOUT_MS = 10000;

// 마커(CustomOverlay) 스타일 — 선택 여부에 따라 바뀐다
const PIN_BASE =
  'flex items-center gap-1 pl-1.5 pr-2.5 h-8 rounded-full border text-xs font-bold whitespace-nowrap transition-transform ' +
  'shadow-[0_2px_8px_rgba(15,23,42,0.18)]';
const PIN_IDLE = 'bg-white text-gray-900 border-gray-200 hover:border-brand-400';
const PIN_ACTIVE = 'bg-brand-500 text-white border-brand-500 scale-110';

/**
 * 탐색용 카카오맵: 장소를 이모지 핀(CustomOverlay)으로 표시
 * - center(설정한 동네 좌표)를 중심으로 시작하고, 동네를 바꾸면 그쪽으로 이동한다
 * - venues 가 바뀌면 핀을 다시 그린다. fitToVenues(검색 중)면 결과가 모두 보이도록 범위를 맞추고,
 *   아니면 동네 중심을 유지한다
 * - 핀 클릭 → onSelect(venueId), 빈 곳 클릭 → onSelect(null)
 * - 지도를 옮기거나 확대·축소해서 멈추면(idle) onBoundsChange('swLat,swLng,neLat,neLng') 를 부른다.
 *   화면은 이 영역의 장소만 서버에서 받아 온다 (전국 데이터를 한 번에 받지 않기 위해)
 * - 현재 위치 버튼(원형): Geolocation 으로 현재 위치로 이동 + 파란 점 표시.
 *   locateBottom(px) 으로 지도 하단에서의 위치를 정한다 (바텀시트 바로 위). null 이면 숨김.
 */
export default function ExploreMap({
  venues,
  selectedId,
  onSelect,
  onFallback,
  center = DEFAULT_CENTER,
  fitToVenues = true,
  locateBottom = 16,
  onBoundsChange,
  className = '',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const pinsRef = useRef(new Map()); // venueId → { overlay, el }
  const myLocRef = useRef(null);
  const homeRef = useRef(null); // 설정한 동네 중심 표시
  const fittedRef = useRef(false); // 직전에 결과 범위에 맞췄는지
  const centerRef = useRef(center);
  centerRef.current = center;
  const { lat: centerLat, lng: centerLng } = center;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onBoundsChangeRef = useRef(onBoundsChange);
  onBoundsChangeRef.current = onBoundsChange;
  const [status, setStatus] = useState('loading'); // loading | ready | unavailable
  const [locating, setLocating] = useState(false);

  // 지도 생성 (한 번)
  useEffect(() => {
    const kakao = window.kakao;
    if (!kakao?.maps?.load) {
      setStatus('unavailable');
      return undefined;
    }
    let cancelled = false;
    const pins = pinsRef.current;
    const timer = setTimeout(() => !cancelled && !mapRef.current && setStatus('unavailable'), LOAD_TIMEOUT_MS);
    kakao.maps.load(() => {
      clearTimeout(timer);
      if (cancelled || !containerRef.current) return;
      const map = new kakao.maps.Map(containerRef.current, {
        center: new kakao.maps.LatLng(centerRef.current.lat, centerRef.current.lng),
        level: NEIGHBORHOOD_LEVEL,
      });
      kakao.maps.event.addListener(map, 'click', () => onSelectRef.current(null));
      let lastBounds = '';
      const reportBounds = () => {
        const b = map.getBounds?.();
        if (!b || !onBoundsChangeRef.current) return;
        const sw = b.getSouthWest();
        const ne = b.getNorthEast();
        const next = formatBounds({ swLat: sw.getLat(), swLng: sw.getLng(), neLat: ne.getLat(), neLng: ne.getLng() });
        if (next === lastBounds) return; // 같은 영역이면 다시 부르지 않는다
        lastBounds = next;
        onBoundsChangeRef.current(next);
      };
      kakao.maps.event.addListener(map, 'idle', reportBounds);
      mapRef.current = map;
      setStatus('ready');
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      pins.forEach(({ overlay }) => overlay.setMap(null));
      pins.clear();
      homeRef.current = null;
      mapRef.current = null;
    };
  }, []);

  // 장소 핀 다시 그리기 + 범위 맞추기
  useEffect(() => {
    const map = mapRef.current;
    const kakao = window.kakao;
    if (status !== 'ready' || !map) return;

    pinsRef.current.forEach(({ overlay }) => overlay.setMap(null));
    pinsRef.current.clear();

    const withCoords = venues.filter((v) => Number.isFinite(v.lat) && Number.isFinite(v.lng));
    withCoords.forEach((v) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `${PIN_BASE} ${PIN_IDLE}`;
      el.setAttribute('aria-label', `${v.name} 지도 핀`);
      const tone = sportTone(v.sport);
      el.innerHTML = `<span class="w-6 h-6 rounded-full flex items-center justify-center ${tone.bg} ${tone.fg}" aria-hidden="true">${sportIconMarkup(v.sport, { className: 'w-4 h-4', strokeWidth: 2 })}</span><span></span>`;
      el.lastChild.textContent = v.name.length > 10 ? `${v.name.slice(0, 10)}…` : v.name;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectRef.current(v.id);
      });
      const overlay = new kakao.maps.CustomOverlay({
        position: new kakao.maps.LatLng(v.lat, v.lng),
        content: el,
        yAnchor: 1.2,
        clickable: true,
        map,
      });
      pinsRef.current.set(v.id, { overlay, el });
    });

    const wasFitted = fittedRef.current;
    fittedRef.current = fitToVenues;
    if (!fitToVenues) {
      // 필터를 풀었을 때만 동네 중심으로 돌아간다 (처음엔 이미 동네 중심, 사용자가 옮긴 지도는 그대로)
      if (wasFitted) {
        map.setCenter(new kakao.maps.LatLng(centerRef.current.lat, centerRef.current.lng));
        map.setLevel(NEIGHBORHOOD_LEVEL);
      }
    } else if (withCoords.length === 1) {
      map.setCenter(new kakao.maps.LatLng(withCoords[0].lat, withCoords[0].lng));
      map.setLevel(4);
    } else if (withCoords.length > 1) {
      const bounds = new kakao.maps.LatLngBounds();
      withCoords.forEach((v) => bounds.extend(new kakao.maps.LatLng(v.lat, v.lng)));
      map.setBounds(bounds, 150, 40, 140, 40); // 상단 검색창·하단 시트 공간을 남긴다
    }
  }, [venues, status, fitToVenues]);

  // 설정한 동네가 바뀌면 그 위치로 이동 + 중심 표시
  useEffect(() => {
    const map = mapRef.current;
    const kakao = window.kakao;
    if (status !== 'ready' || !map || !Number.isFinite(centerLat) || !Number.isFinite(centerLng)) return;
    const pos = new kakao.maps.LatLng(centerLat, centerLng);
    if (!homeRef.current) {
      const dot = document.createElement('div');
      dot.className = 'w-3.5 h-3.5 rounded-full bg-white border-[3px] border-brand-500 shadow';
      dot.setAttribute('aria-label', '설정한 동네 중심');
      dot.title = '설정한 동네';
      homeRef.current = new kakao.maps.CustomOverlay({ position: pos, content: dot, map, zIndex: 0 });
    } else {
      homeRef.current.setPosition(pos);
      map.setCenter(pos);
      map.setLevel(NEIGHBORHOOD_LEVEL);
    }
  }, [centerLat, centerLng, status]);

  // 선택 핀 강조 + 이동
  useEffect(() => {
    pinsRef.current.forEach(({ el, overlay }, venueId) => {
      const active = venueId === selectedId;
      el.className = `${PIN_BASE} ${active ? PIN_ACTIVE : PIN_IDLE}`;
      el.setAttribute('aria-pressed', String(active));
      overlay.setZIndex?.(active ? 10 : 1);
    });
    const v = venues.find((x) => x.id === selectedId);
    if (v && mapRef.current && window.kakao) mapRef.current.panTo(new window.kakao.maps.LatLng(v.lat, v.lng));
  }, [selectedId, venues]);

  const goToMyLocation = () => {
    if (!navigator.geolocation) {
      window.alert('이 브라우저에서는 현재 위치를 사용할 수 없어요.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { kakao } = window;
        const map = mapRef.current;
        if (!map) return;
        const here = new kakao.maps.LatLng(pos.coords.latitude, pos.coords.longitude);
        map.setCenter(here);
        map.setLevel(5);
        if (!myLocRef.current) {
          const dot = document.createElement('div');
          dot.className = 'w-4 h-4 rounded-full bg-brand-500 ring-4 ring-brand-500/25 border-2 border-white shadow';
          dot.setAttribute('aria-label', '내 위치');
          myLocRef.current = new kakao.maps.CustomOverlay({ position: here, content: dot, map });
        } else {
          myLocRef.current.setPosition(here);
        }
      },
      () => {
        setLocating(false);
        window.alert('현재 위치를 가져올 수 없어요. 위치 권한을 확인해 주세요.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  if (status === 'unavailable') {
    return (
      <div className={`flex flex-col items-center justify-center bg-gray-100 text-center px-6 ${className}`} role="note">
        <span className="w-14 h-14 rounded-2xl bg-white shadow-card flex items-center justify-center">
          <MapPinOff className="w-7 h-7 text-gray-400" aria-hidden="true" />
        </span>
        <p className="mt-4 text-[15px] font-bold text-gray-900">카카오맵을 불러오지 못했어요</p>
        <p className="mt-1 text-xs text-gray-500">REACT_APP_KAKAO_MAP_KEY 설정과 카카오 개발자 콘솔의 도메인 등록을 확인해 주세요.</p>
        {onFallback && (
          <button
            type="button"
            onClick={onFallback}
            className="mt-5 inline-flex items-center gap-1.5 h-11 px-5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 transition-colors"
          >
            <List className="w-4 h-4" aria-hidden="true" />
            목록으로 보기
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`relative ${className}`}>
      <div ref={containerRef} className="absolute inset-0" data-testid="explore-map" />
      {status === 'loading' && <div className="absolute inset-0 bg-gray-100 animate-pulse" />}
      {status === 'ready' && locateBottom != null && (
        <button
          type="button"
          onClick={goToMyLocation}
          disabled={locating}
          aria-label="내 위치로 이동"
          title="내 위치로 이동"
          style={{ bottom: locateBottom }}
          className="absolute right-4 z-10 w-12 h-12 rounded-full bg-white shadow-float flex items-center justify-center
                     text-gray-700 hover:text-brand-500 active:scale-95 transition disabled:opacity-60"
        >
          {locating ? (
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
          ) : (
            <LocateFixed className="w-5 h-5" aria-hidden="true" />
          )}
        </button>
      )}
    </div>
  );
}
