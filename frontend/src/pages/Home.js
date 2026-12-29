import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import TopBar from '../components/TopBar';
import EventBanner from '../components/EventBanner';
import CategoryGrid, { buildCategories } from '../components/CategoryGrid';
import { useSports } from '../sports/sportsStore';
import MeetupCarousel from '../components/MeetupCarousel';
import VenueList from '../components/VenueList';
import GuestScheduleList from '../components/GuestScheduleList';
import BottomNav from '../components/BottomNav';
import { useUserLocation } from '../location/locationStore';
import { boundsAround, formatNear, withDistance } from '../location/geo';
import { fetchMeetups } from '../api/meetups';
import { toMeetupCard } from '../utils/meetups';
import { venueSports } from '../utils/venues';

const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';
const MAX_MEETUP_CARDS = 10;
// '게스트 모집'을 누르면 2주 안의 급구 일정을 받는다
const GUEST_DAYS = 14;
const GUEST_LIMIT = 50;
// 홈의 '주변 장소'는 설정한 동네 반경 안의 장소만 받는다 (전국 데이터를 한 번에 받지 않기 위해)
const NEARBY_RADIUS_KM = 15;

export default function Home() {
  // 설정한 동네. 장소·번개 모임·게스트 모집 모두 이 동네에서 가까운 것을 받고, 동네를 바꾸면 다시 받는다
  const userLocation = useUserLocation();
  const near = formatNear(userLocation);

  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [category, setCategory] = useState(null);
  // 번개 모임 = 공개 동호회의 7일 안 일정 (GET /api/meetups). 실패해도 장소 목록은 그대로 보여준다.
  const [rawMeetups, setRawMeetups] = useState([]);
  const [meetupsLoading, setMeetupsLoading] = useState(true);
  const [meetupsError, setMeetupsError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setMeetupsLoading(true);
    setMeetupsError(false);
    fetchMeetups({ near })
      .then((list) => {
        if (!cancelled) setRawMeetups(list);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setMeetupsError(true);
      })
      .finally(() => {
        if (!cancelled) setMeetupsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [near]);

  // 설정한 동네 기준 가까운 순 (각 장소에 distance(km)가 붙는다)
  const nearbyBounds = useMemo(() => boundsAround(userLocation, NEARBY_RADIUS_KM), [userLocation]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    axios
      .get(`${API_BASE}/api/venues`, { params: nearbyBounds ? { bounds: nearbyBounds } : {} })
      .then((res) => {
        if (!cancelled) setVenues(res.data);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setError('장소 목록을 불러오지 못했어요. 백엔드 서버가 켜져 있는지 확인해 주세요.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [nearbyBounds]);

  const nearVenues = useMemo(() => withDistance(venues, userLocation), [venues, userLocation]);
  // 번개 모임도 설정한 동네 기준 가까운 순 (같은 거리면 서버가 준 시작 시각 순)
  const meetups = useMemo(
    () => withDistance(rawMeetups, userLocation).slice(0, MAX_MEETUP_CARDS).map((m) => toMeetupCard(m)),
    [rawMeetups, userLocation]
  );

  // '게스트 모집' = 동호회가 급구 중인 일정 (GET /api/meetups?guest=1). 처음 누를 때 받고, 동네가 바뀌면 다시 받는다.
  const [guests, setGuests] = useState({ near: null, list: [] }); // near: 이 목록을 받은 기준 동네
  const guestsReady = guests.near === near;
  const [guestsError, setGuestsError] = useState(null);
  const guestSelected = category === 'guest';
  useEffect(() => {
    if (!guestSelected || guestsReady) return undefined;
    let cancelled = false;
    setGuestsError(null);
    fetchMeetups({ days: GUEST_DAYS, limit: GUEST_LIMIT, guest: true, near })
      .then((list) => {
        if (!cancelled) setGuests({ near, list });
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setGuestsError('게스트 모집 일정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
      });
    return () => {
      cancelled = true;
    };
  }, [guestSelected, guestsReady, near]);
  // 신청할 수 있는 급구를 먼저, 그 안에서 가까운 순
  const guestCards = useMemo(() => {
    const cards = withDistance(guests.list, userLocation).map((m) => toMeetupCard(m));
    return [...cards.filter((c) => c.guestStatus !== '마감'), ...cards.filter((c) => c.guestStatus === '마감')];
  }, [guests, userLocation]);

  // 카테고리 선택에 따라 장소 리스트 필터링
  // 카테고리 = 고정 메뉴 + DB 종목 (GET /api/sports)
  const sports = useSports();
  const categories = useMemo(() => buildCategories(sports), [sports]);
  const selected = categories.find((c) => c.key === category);
  const filteredVenues = useMemo(() => {
    if (!selected) return nearVenues;
    if (selected.key === 'popular') return [...nearVenues].sort((a, b) => b.club_count - a.club_count);
    if (selected.key === 'guest') return nearVenues; // 게스트 모집은 장소 목록 대신 급구 일정 목록을 보여 준다
    return nearVenues.filter((v) => venueSports(v).some((name) => selected.sports.includes(name)));
  }, [nearVenues, selected]);

  const listTitle = selected
    ? selected.key === 'popular'
      ? '동호회가 많은 장소'
      : `${selected.label} 장소`
    : '내 주변 운동 장소';
  const listSubtitle = selected?.key === 'popular' ? null : `${userLocation.label} 기준 가까운 순`;

  return (
    <div className="min-h-screen bg-gray-200">
      <div className="relative mx-auto max-w-[480px] min-h-screen bg-gray-50 pb-24 shadow-xl">
        <TopBar />
        <EventBanner />
        <CategoryGrid categories={categories} selected={category} onSelect={setCategory} />
        {!meetupsError && <MeetupCarousel meetups={meetups} loading={meetupsLoading} />}
        {guestSelected ? (
          <GuestScheduleList
            cards={guestCards}
            loading={!guestsReady && !guestsError}
            error={guestsReady ? null : guestsError}
            subtitle={`${userLocation.label} 기준 가까운 순 · 동호회에 가입하지 않아도 참여 신청할 수 있어요`}
            onReset={() => setCategory(null)}
          />
        ) : (
          <VenueList
            title={listTitle}
            subtitle={listSubtitle}
            venues={filteredVenues}
            loading={loading}
            error={error}
            onReset={selected ? () => setCategory(null) : undefined}
          />
        )}
        <BottomNav active="home" />
      </div>
    </div>
  );
}
