import { render, screen, fireEvent, waitFor, act, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { AppRoutes } from './App';
import { AuthProvider } from './auth/AuthContext';
import { resetSportsCache } from './sports/sportsStore';
import { resetUserLocation, setUserLocation } from './location/locationStore';

jest.mock('axios');

// 실제 서버 없이 소켓 동작을 흉내 내는 가짜 socket.io-client
// (CRA는 테스트마다 jest.fn 구현을 초기화하므로 일반 함수로 만든다)
jest.mock('socket.io-client', () => {
  class FakeSocket {
    constructor(url, opts) {
      this.url = url;
      this.opts = opts;
      this.handlers = {};
      this.emitted = [];
      this.responders = {};
      this.disconnected = false;
    }
    on(ev, cb) {
      this.handlers[ev] = cb;
      return this;
    }
    timeout() {
      return this;
    }
    emit(ev, payload, cb) {
      this.emitted.push({ ev, payload });
      const respond = this.responders[ev];
      if (respond && cb) {
        const res = respond(payload);
        if (res !== undefined) cb(...(ev === 'chat:send' ? [null, res] : [res]));
      }
    }
    fire(ev, data) {
      this.handlers[ev]?.(data);
    }
    disconnect() {
      this.disconnected = true;
    }
  }
  const state = { sockets: [] };
  return {
    io: (url, opts) => {
      const s = new FakeSocket(url, opts);
      state.sockets.push(s);
      return s;
    },
    __state: state,
  };
});

const VENUES = [
  { id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴', address: '서울 송파구', club_count: 2 },
  { id: 2, name: '성수 루프탑 풋살장', sport: '풋살', address: '서울 성동구', club_count: 1 },
];

const CLUBS_RESPONSE = {
  venue: { id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴', address: '서울 송파구', phone: null },
  clubs: [
    {
      id: 1, name: '잠실 셔틀콕즈', description: '초보 환영', is_public: true,
      recruit_status: 'recruiting', is_new: true, member_count: 4, max_members: 30,
      monthly_fee: 20000, skill_level: '초보~중수', activity_time: '매주 토 09:00~12:00',
      owner: { id: 1, nickname: '민수' },
      activity: { recent_schedule_count: 8, avg_attendance: 12.4, attendance_rate: 41 },
    },
    {
      id: 4, name: '반포 3on3', description: null, is_public: true,
      recruit_status: 'closed', is_new: false, member_count: 2, max_members: 10,
      monthly_fee: 0, skill_level: '중수~고수', activity_time: '매주 토 16:00~19:00',
      owner: { id: 5, nickname: '동현' },
      activity: { recent_schedule_count: 0, avg_attendance: null, attendance_rate: null },
    },
  ],
};

function renderApp(path = '/') {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>
  );
}

// 테스트용 JWT (payload: { userId: 7, exp: 2100년 })
const FAKE_TOKEN = `x.${btoa(JSON.stringify({ userId: 7, exp: 4102444800 }))}.y`;
const ME = { id: 7, email: 'test@example.com', nickname: '테스터', phone: null, created_at: '2026-11-18 05:00:00' };

beforeEach(() => {
  localStorage.clear();
  resetSportsCache();
  resetUserLocation();
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  jest.spyOn(window, 'alert').mockImplementation(() => {});
  axios.get.mockImplementation((url) => {
    if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
    return Promise.resolve({ data: url.endsWith('/clubs') ? CLUBS_RESPONSE : VENUES });
  });
});

test('메인 화면의 주요 섹션과 API 데이터를 보여준다', async () => {
  renderApp();
  expect(screen.getByText('송파구 잠실동')).toBeInTheDocument();
  expect(screen.getByText('장비 챙겨서 운동장으로!')).toBeInTheDocument();
  expect(screen.getByText('다가오는 번개 모임')).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: '잠실 배드민턴 체육관' })).toBeInTheDocument();
});

test('메인 화면은 설정한 동네 반경 안의 장소만 서버에 요청한다 (bounds)', async () => {
  renderApp();
  await screen.findByRole('heading', { name: '잠실 배드민턴 체육관' });
  const call = axios.get.mock.calls.find(([u, opts]) => u === 'http://localhost:5001/api/venues' && opts?.params?.bounds);
  expect(call).toBeTruthy();
  const [swLat, swLng, neLat, neLng] = call[1].params.bounds.split(',').map(Number);
  // 기본 동네(잠실 37.5133, 127.1001)를 가운데에 두고 위아래·양옆으로 넓힌 사각형
  expect(swLat).toBeLessThan(37.5133);
  expect(neLat).toBeGreaterThan(37.5133);
  expect(swLng).toBeLessThan(127.1001);
  expect(neLng).toBeGreaterThan(127.1001);
  expect(neLat - swLat).toBeGreaterThan(0.2);
  expect(neLat - swLat).toBeLessThan(0.3);
});

test('카테고리를 누르면 해당 종목 장소만 보여준다', async () => {
  renderApp();
  await screen.findByRole('heading', { name: '성수 루프탑 풋살장' });
  const badminton = screen.getByRole('button', { name: '배드민턴' });
  // 종목 칸은 이모지 대신 라인 아이콘
  expect(within(badminton).getByTestId('sport-icon-배드민턴')).toBeInTheDocument();
  fireEvent.click(badminton);
  expect(screen.getByText('배드민턴 장소')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: '성수 루프탑 풋살장' })).not.toBeInTheDocument();
});

test('장소 카드를 누르면 동호회 메뉴판 화면으로 이동한다', async () => {
  renderApp();
  fireEvent.click(await screen.findByRole('heading', { name: '잠실 배드민턴 체육관' }));
  expect(await screen.findByText('잠실 셔틀콕즈')).toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/venues/1/clubs', { headers: {} });
});

describe('홈 번개 모임 (공개 동호회의 다가오는 일정)', () => {
  // 기본 동네(송파구 잠실동, 37.5133/127.1001) 기준: 잠실이 가깝고 성수가 멀다
  const MEETUPS = [
    {
      id: 11, title: '수요 야간 풋살', start_at: '2099-12-09 20:00:00', end_at: null,
      capacity: null, fee: 10000, attend_count: 3, is_closed: false, sport: '풋살',
      lat: 37.5445, lng: 127.0557, club: { id: 2, name: '성수 FC' },
      venue: { id: 2, name: '성수 루프탑 풋살장', address: '서울 성동구' }, club_venue_id: 2,
    },
    {
      id: 10, title: '토요 정기 운동', start_at: '2099-12-12 09:00:00', end_at: null,
      capacity: 10, fee: 5000, attend_count: 9, is_closed: false, sport: '배드민턴',
      lat: 37.5154, lng: 127.073, club: { id: 1, name: '잠실 셔틀콕즈' },
      venue: { id: 1, name: '잠실 배드민턴 체육관', address: '서울 송파구' }, club_venue_id: 1,
    },
  ];

  function mockHome(meetups) {
    axios.get.mockImplementation((url) => {
      if (url.includes('/api/meetups')) {
        return meetups instanceof Error ? Promise.reject(meetups) : Promise.resolve({ data: { meetups } });
      }
      return Promise.resolve({ data: url.endsWith('/clubs') ? CLUBS_RESPONSE : VENUES });
    });
  }

  test('실제 일정을 가까운 순으로 보여주고, 누르면 그 동호회의 장소 화면으로 간다', async () => {
    mockHome(MEETUPS);
    renderApp();
    const near = await screen.findByRole('heading', { name: '토요 정기 운동' });
    const far = screen.getByRole('heading', { name: '수요 야간 풋살' });
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/meetups?days=7&limit=20&near=37.5133,127.1001');
    // 잠실(가까움)이 성수(멂)보다 먼저
    expect(near.compareDocumentPosition(far) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('9/10명')).toBeInTheDocument();
    expect(screen.getByText('마감임박')).toBeInTheDocument();
    expect(screen.getByText('3명 참석')).toBeInTheDocument(); // 정원 없는 일정
    expect(screen.getByText('성수 FC')).toBeInTheDocument();

    fireEvent.click(near);
    expect(await screen.findByText('잠실 셔틀콕즈')).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/venues/1/clubs', { headers: {} });
  });

  test('동네를 바꾸면 그 동네에서 가까운 모임을 다시 받는다', async () => {
    const busan = {
      ...MEETUPS[0], id: 12, title: '해운대 풋살', lat: 35.1631, lng: 129.1636,
      venue: { id: 9, name: '해운대 풋살장', address: '부산 해운대구' },
    };
    axios.get.mockImplementation((url) => {
      if (url.includes('/api/meetups')) {
        return Promise.resolve({ data: { meetups: url.includes('near=35.1631,129.1636') ? [busan] : MEETUPS } });
      }
      return Promise.resolve({ data: VENUES });
    });
    renderApp();
    expect(await screen.findByRole('heading', { name: '토요 정기 운동' })).toBeInTheDocument();
    act(() => {
      setUserLocation({ label: '해운대구 우동', lat: 35.16312, lng: 129.16358 });
    });
    expect(await screen.findByRole('heading', { name: '해운대 풋살' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '토요 정기 운동' })).not.toBeInTheDocument();
  });

  test('예정된 공개 모임이 없으면 안내 문구를 보여준다', async () => {
    mockHome([]);
    renderApp();
    expect(await screen.findByText('일주일 안에 열리는 공개 모임이 아직 없어요.')).toBeInTheDocument();
  });

  test('모임을 못 불러와도 장소 목록은 그대로 보여준다', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockHome(new Error('network'));
    renderApp();
    expect(await screen.findByRole('heading', { name: '잠실 배드민턴 체육관' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('다가오는 번개 모임')).not.toBeInTheDocument());
    console.error.mockRestore();
  });
});

describe('동호회 급구: 게스트 모집 목록과 참여 신청 (급구 2차)', () => {
  // 기본 동네(잠실) 기준: 잠실이 가깝고 성수가 멀다
  const GUEST_MEETUPS = [
    {
      id: 21, title: '토요 복식 게스트', start_at: '2099-12-12 09:00:00', end_at: null,
      capacity: 12, fee: 5000, attend_count: 8, is_closed: false, guest: { slots: 2, approved: 2, open: false },
      sport: '배드민턴', lat: 37.5154, lng: 127.073, club: { id: 1, name: '잠실 셔틀콕즈' },
      venue: { id: 1, name: '잠실 배드민턴 체육관', address: '서울 송파구' }, club_venue_id: 1,
    },
    {
      id: 22, title: '수요 풋살 용병', start_at: '2099-12-09 20:00:00', end_at: null,
      capacity: 12, fee: 10000, attend_count: 9, is_closed: false, guest: { slots: 3, approved: 1, open: true },
      sport: '풋살', lat: 37.5445, lng: 127.0557, club: { id: 2, name: '성수 FC' },
      venue: { id: 2, name: '성수 루프탑 풋살장', address: '서울 성동구' }, club_venue_id: 2,
    },
  ];

  const GUEST_INFO = {
    schedule: {
      id: 22, title: '수요 풋살 용병', start_at: '2099-12-09 20:00:00', end_at: '2099-12-09 22:00:00',
      fee: 10000, capacity: 12, guest_slots: 3, guest_count: 1, attend_count: 8, guest_open: true, closed_reason: null,
      sport: '풋살', club: { id: 2, name: '성수 FC' }, venue: { id: 2, name: '성수 루프탑 풋살장', address: '서울 성동구' },
    },
    is_member: false,
    my_application: null,
  };

  function mockGuestApi({ guestInfo = GUEST_INFO, meetups = [], guestMeetups = GUEST_MEETUPS } = {}) {
    let info = guestInfo;
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.includes('/api/meetups')) {
        return Promise.resolve({ data: { meetups: url.includes('guest=1') ? guestMeetups : meetups } });
      }
      if (url.endsWith('/api/schedules/22/guest')) {
        return info instanceof Error ? Promise.reject(info) : Promise.resolve({ data: info });
      }
      return Promise.resolve({ data: url.endsWith('/clubs') ? CLUBS_RESPONSE : VENUES });
    });
    return { setInfo: (next) => (info = next) };
  }

  test('홈 번개 카드의 급구 일정은 급구 표시가 있고, 누르면 급구 안내 화면으로 간다', async () => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    mockGuestApi({ meetups: [GUEST_MEETUPS[1]] });
    renderApp();
    const card = await screen.findByRole('heading', { name: '수요 풋살 용병' });
    expect(within(card.closest('a')).getByText('게스트 필요')).toBeInTheDocument();
    fireEvent.click(card);
    expect(await screen.findByRole('button', { name: '참여 신청하기' })).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/schedules/22/guest', {
      headers: { Authorization: `Bearer ${FAKE_TOKEN}` },
    });
  });

  test("'게스트 모집'을 누르면 급구 일정을 신청 가능한 것 먼저 보여 준다", async () => {
    mockGuestApi();
    renderApp();
    await screen.findByRole('heading', { name: '잠실 배드민턴 체육관' });
    fireEvent.click(screen.getByRole('button', { name: '게스트 모집' }));
    expect(await screen.findByText('게스트 모집 중인 일정')).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/meetups?days=14&limit=50&guest=1&near=37.5133,127.1001');
    const open = await screen.findByRole('heading', { name: '수요 풋살 용병' });
    const closed = screen.getByRole('heading', { name: '토요 복식 게스트' });
    // 성수(멂)라도 신청할 수 있는 급구가 잠실(가까움)의 마감된 급구보다 먼저
    expect(open.compareDocumentPosition(closed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('게스트 2자리')).toBeInTheDocument();
    expect(screen.getByText('게스트 마감')).toBeInTheDocument();
    // 장소 목록 대신 급구 목록
    expect(screen.queryByText('게스트 모집 장소')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '전체 보기' }));
    expect(await screen.findByText('내 주변 운동 장소')).toBeInTheDocument();
  });

  test('게스트 모집 목록도 동네를 바꾸면 다시 받고, 같은 동네에서 다시 열면 받아 둔 목록을 쓴다', async () => {
    mockGuestApi();
    renderApp();
    const guestCalls = () => axios.get.mock.calls.filter(([url]) => url.includes('guest=1')).map(([url]) => url);
    fireEvent.click(await screen.findByRole('button', { name: '게스트 모집' }));
    await screen.findByRole('heading', { name: '수요 풋살 용병' });
    fireEvent.click(screen.getByRole('button', { name: '전체 보기' }));
    fireEvent.click(screen.getByRole('button', { name: '게스트 모집' }));
    await screen.findByRole('heading', { name: '수요 풋살 용병' });
    expect(guestCalls()).toHaveLength(1);

    act(() => {
      setUserLocation({ label: '해운대구 우동', lat: 35.1631, lng: 129.1636 });
    });
    await waitFor(() => expect(guestCalls()).toHaveLength(2));
    expect(guestCalls()[1]).toContain('near=35.1631,129.1636');
    expect(await screen.findByRole('heading', { name: '수요 풋살 용병' })).toBeInTheDocument();
  });

  test('급구 일정이 없으면 안내 문구를 보여 준다', async () => {
    mockGuestApi({ guestMeetups: [] });
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: '게스트 모집' }));
    expect(await screen.findByText('2주 안에 게스트를 구하는 일정이 아직 없어요.')).toBeInTheDocument();
  });

  test('로그인하지 않으면 급구 안내 화면 대신 로그인 화면으로 간다', async () => {
    mockGuestApi();
    renderApp('/schedules/22/guest');
    expect(await screen.findByRole('button', { name: '로그인' })).toBeInTheDocument();
  });

  test('비회원은 한마디와 함께 신청하고, 승인 대기 상태에서 신청을 취소할 수 있다', async () => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    const api = mockGuestApi();
    renderApp('/schedules/22/guest');
    expect(await screen.findByRole('heading', { name: '수요 풋살 용병' })).toBeInTheDocument();
    expect(screen.getByText('성수 FC')).toBeInTheDocument();
    expect(screen.getByText('참가비 10,000원')).toBeInTheDocument();
    expect(screen.getByText(/게스트 1 \/ 3명 확정/)).toBeInTheDocument();
    expect(screen.getByText(/전체 9 \/ 12명/)).toBeInTheDocument();

    const pending = { id: 5, status: 'pending', message: '구력 2년', created_at: '', updated_at: '' };
    axios.post.mockImplementationOnce(() => {
      api.setInfo({ ...GUEST_INFO, my_application: pending });
      return Promise.resolve({ data: { message: '참여를 신청했어요. 운영진이 확인하면 확정돼요.', application: pending } });
    });
    fireEvent.change(screen.getByLabelText('운영진에게 한마디 (선택)'), { target: { value: '구력 2년' } });
    fireEvent.click(screen.getByRole('button', { name: '참여 신청하기' }));
    expect(await screen.findByText('승인 대기 중')).toBeInTheDocument();
    expect(axios.post).toHaveBeenCalledWith(
      'http://localhost:5001/api/schedules/22/guest-applications',
      { message: '구력 2년' },
      { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } }
    );
    expect(screen.getByText('참여를 신청했어요. 운영진이 확인하면 확정돼요.')).toBeInTheDocument();
    expect(screen.getByText('내 한마디: 구력 2년')).toBeInTheDocument();

    axios.delete.mockImplementationOnce(() => {
      api.setInfo({ ...GUEST_INFO, my_application: { ...pending, status: 'cancelled' } });
      return Promise.resolve({ data: { message: '참여 신청을 취소했어요.' } });
    });
    fireEvent.click(screen.getByRole('button', { name: '신청 취소' }));
    expect(await screen.findByRole('button', { name: '참여 신청하기' })).toBeInTheDocument();
    expect(axios.delete).toHaveBeenCalledWith('http://localhost:5001/api/schedules/22/guest-applications/me', {
      headers: { Authorization: `Bearer ${FAKE_TOKEN}` },
    });
  });

  test('신청이 실패하면 서버 메시지를 보여 준다', async () => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    mockGuestApi();
    renderApp('/schedules/22/guest');
    axios.post.mockRejectedValueOnce({ response: { status: 409, data: { error: '게스트 자리가 모두 찼어요.' } } });
    fireEvent.click(await screen.findByRole('button', { name: '참여 신청하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('게스트 자리가 모두 찼어요.');
  });

  test('확정·거절·회원·마감 상태를 각각 안내한다', async () => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    const api = mockGuestApi({
      guestInfo: { ...GUEST_INFO, my_application: { id: 5, status: 'approved', message: null } },
    });
    const { unmount } = renderApp('/schedules/22/guest');
    expect(await screen.findByText('참여 확정')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '참여 취소' })).toBeInTheDocument();
    unmount();

    api.setInfo({ ...GUEST_INFO, my_application: { id: 5, status: 'rejected', message: null } });
    const second = renderApp('/schedules/22/guest');
    expect(await screen.findByText('신청 거절')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '참여 신청하기' })).not.toBeInTheDocument();
    second.unmount();

    // 확정됐다가 운영진이 취소한 경우는 거절과 다르게 안내한다 (2027-01-02)
    api.setInfo({ ...GUEST_INFO, my_application: { id: 5, status: 'rejected', message: null, removed_at: '2099-12-08 01:00:00' } });
    const removed = renderApp('/schedules/22/guest');
    expect(await screen.findByText('확정 취소됨')).toBeInTheDocument();
    expect(screen.getByText(/장소로 가지 마세요/)).toBeInTheDocument();
    expect(screen.queryByText('신청 거절')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /참여 신청하기|참여 취소/ })).not.toBeInTheDocument();
    removed.unmount();

    api.setInfo({ ...GUEST_INFO, is_member: true });
    const third = renderApp('/schedules/22/guest');
    expect(await screen.findByText('이 동호회 회원이에요. 동호회 일정에서 참석 투표를 해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '동호회로 가기 ›' })).toHaveAttribute('href', '/clubs/2');
    third.unmount();

    api.setInfo({ ...GUEST_INFO, schedule: { ...GUEST_INFO.schedule, guest_open: false, closed_reason: '게스트 자리가 모두 찼어요.' } });
    renderApp('/schedules/22/guest');
    expect(await screen.findByText('게스트 자리가 모두 찼어요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '참여 신청하기' })).not.toBeInTheDocument();
  });

  test('급구가 아닌 일정이면 안내와 홈 링크를 보여 준다', async () => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    mockGuestApi({ guestInfo: Object.assign(new Error('404'), { response: { status: 404, data: { error: 'x' } } }) });
    renderApp('/schedules/22/guest');
    expect(await screen.findByText('지금 게스트를 구하는 일정이 아니에요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '홈으로 가기 ›' })).toBeInTheDocument();
  });
});

test('동호회 카드에 상태 뱃지, 회원 수, 실력, 활동 시간, 버튼을 보여준다', async () => {
  renderApp('/venues/1');
  expect(await screen.findByText('신규 모집중')).toBeInTheDocument();
  expect(screen.getByText('모집 마감')).toBeInTheDocument();
  expect(screen.getByText('4 / 30명')).toBeInTheDocument();
  expect(screen.getByText('초보~중수')).toBeInTheDocument();
  expect(screen.getByText('매주 토 09:00~12:00')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '가입 신청' })).toBeInTheDocument();
  // 모집 중이면 문의하기 + 가입 신청, 마감이면 문의하기만
  expect(screen.getAllByRole('button', { name: '문의하기' })).toHaveLength(2);
  // 최근 한 달 활동: 일정이 있으면 일정 수·평균 인원·참석률, 없으면 '일정 없음'만
  expect(screen.getByText('최근 한 달 일정 8번 · 평균 12명')).toBeInTheDocument();
  expect(screen.getByText('41%')).toBeInTheDocument();
  expect(screen.getByText('최근 한 달 일정 없음')).toBeInTheDocument();
  expect(screen.getAllByText('참석률')).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: '마감' }));
  expect(screen.queryByText('잠실 셔틀콕즈')).not.toBeInTheDocument();
});

test('존재하지 않는 장소면 안내와 홈 버튼을 보여준다', async () => {
  axios.get.mockRejectedValueOnce({ response: { status: 404 } });
  renderApp('/venues/999');
  expect(await screen.findByText('존재하지 않는 장소예요.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '홈으로 가기' })).toBeInTheDocument();
});

test('로그인 안 한 상태에서 마이페이지를 누르면 로그인 화면으로 간다', async () => {
  renderApp();
  fireEvent.click(screen.getByRole('button', { name: '마이페이지' }));
  expect(await screen.findByRole('button', { name: '로그인' })).toBeInTheDocument();
});

test('로그인 성공 시 토큰을 저장하고 메인으로 이동, 마이페이지에 프로필과 로그아웃이 보인다', async () => {
  axios.post.mockResolvedValueOnce({ data: { token: FAKE_TOKEN, user: ME } });
  renderApp('/login');

  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'test@example.com' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'password123' } });
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));

  expect(await screen.findByText('다가오는 번개 모임')).toBeInTheDocument();
  expect(axios.post).toHaveBeenCalledWith('http://localhost:5001/api/auth/login', {
    email: 'test@example.com',
    password: 'password123',
  });
  expect(localStorage.getItem('wtp.token')).toBe(FAKE_TOKEN);

  fireEvent.click(screen.getByRole('button', { name: '마이페이지' }));
  expect(await screen.findByText('test@example.com', { selector: 'p' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));
  await waitFor(() => expect(localStorage.getItem('wtp.token')).toBeNull());
  expect(await screen.findByText('다가오는 번개 모임')).toBeInTheDocument();
});

test('로그인 실패 시 서버 에러 메시지를 보여준다', async () => {
  axios.post.mockRejectedValueOnce({ response: { status: 401, data: { error: '이메일 또는 비밀번호가 올바르지 않습니다.' } } });
  renderApp('/login');
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'a@b.com' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'wrongpass' } });
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('이메일 또는 비밀번호가 올바르지 않습니다.');
  expect(localStorage.getItem('wtp.token')).toBeNull();
});

test('회원가입은 입력값을 검증하고, 성공하면 바로 로그인 상태가 된다', async () => {
  renderApp('/register');
  fireEvent.click(screen.getByRole('button', { name: '가입하고 시작하기' }));
  expect(screen.getByText('올바른 이메일 형식이 아니에요.')).toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'new@example.com' } });
  fireEvent.change(screen.getByLabelText('닉네임'), { target: { value: '새친구' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'password123' } });
  fireEvent.change(screen.getByLabelText('비밀번호 확인'), { target: { value: 'password999' } });
  expect(screen.getByText('비밀번호가 일치하지 않아요.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('비밀번호 확인'), { target: { value: 'password123' } });

  axios.post.mockResolvedValueOnce({ data: { token: FAKE_TOKEN, user: { ...ME, nickname: '새친구' } } });
  fireEvent.click(screen.getByRole('button', { name: '가입하고 시작하기' }));
  expect(await screen.findByText('다가오는 번개 모임')).toBeInTheDocument();
  expect(localStorage.getItem('wtp.token')).toBe(FAKE_TOKEN);
});

test('만료된 토큰은 무시하고 로그아웃 상태로 시작한다', async () => {
  const expired = `x.${btoa(JSON.stringify({ userId: 7, exp: 1 }))}.y`;
  localStorage.setItem('wtp.token', expired);
  renderApp('/my');
  expect(await screen.findByRole('button', { name: '로그인' })).toBeInTheDocument();
  expect(localStorage.getItem('wtp.token')).toBeNull();
});

describe('동호회 가입 신청', () => {
  test('비로그인 상태에서 누르면 로그인 안내 후, 로그인하면 원래 화면으로 돌아온다', async () => {
    renderApp('/venues/1');
    fireEvent.click(await screen.findByRole('button', { name: '가입 신청' }));

    expect(screen.getByRole('dialog')).toHaveTextContent('로그인이 필요한 기능입니다.');
    expect(axios.post).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '로그인하러 가기' }));
    expect(await screen.findByRole('button', { name: '로그인' })).toBeInTheDocument();

    axios.post.mockResolvedValueOnce({ data: { token: FAKE_TOKEN, user: ME } });
    fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'test@example.com' } });
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));

    // 메인이 아니라 보던 동호회 화면으로 복귀, 이번엔 토큰을 담아 목록을 다시 조회
    expect(await screen.findByText('동호회 메뉴판')).toBeInTheDocument();
    await waitFor(() =>
      expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/venues/1/clubs', {
        headers: { Authorization: `Bearer ${FAKE_TOKEN}` },
      })
    );
  });

  test('로그인 상태에서 누르면 토큰을 담아 신청하고, 완료 모달과 함께 버튼이 신청 완료로 바뀐다', async () => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(ME));
    axios.post.mockResolvedValueOnce({
      data: { message: '가입 신청이 완료되었습니다. 회장의 승인을 기다려주세요!', membership: { status: 'pending' } },
    });
    renderApp('/venues/1');

    fireEvent.click(await screen.findByRole('button', { name: '가입 신청' }));

    expect(await screen.findByRole('dialog')).toHaveTextContent(
      '가입 신청이 완료되었습니다. 회장의 승인을 기다려주세요!'
    );
    expect(axios.post).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/join', null, {
      headers: { Authorization: `Bearer ${FAKE_TOKEN}` },
    });
    const done = screen.getByRole('button', { name: /신청 완료/ });
    expect(done).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test("확인창에서 '취소'를 누르면 가입 API를 호출하지 않는다", async () => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    window.confirm.mockReturnValueOnce(false);
    renderApp('/venues/1');

    fireEvent.click(await screen.findByRole('button', { name: '가입 신청' }));
    expect(window.confirm).toHaveBeenCalledWith('가입하시겠습니까?');
    expect(axios.post).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '가입 신청' })).toBeEnabled();
  });

  test('이미 신청한 동호회면 서버 안내를 보여주고 버튼을 신청 완료로 바꾼다', async () => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    axios.post.mockRejectedValueOnce({
      response: { status: 409, data: { error: '이미 가입 신청한 동호회입니다. 회장의 승인을 기다려주세요.', status: 'pending' } },
    });
    renderApp('/venues/1');

    fireEvent.click(await screen.findByRole('button', { name: '가입 신청' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('이미 가입 신청한 동호회입니다.');
    expect(screen.getByRole('button', { name: /신청 완료/ })).toBeDisabled();
  });

  test('서버가 알려준 내 가입 상태(my_status)를 버튼에 반영한다', async () => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      return Promise.resolve({
        data: { ...CLUBS_RESPONSE, clubs: [{ ...CLUBS_RESPONSE.clubs[0], my_status: 'approved' }] },
      });
    });
    renderApp('/venues/1');
    expect(await screen.findByRole('button', { name: /가입 완료/ })).toBeDisabled();
    // 회원은 문의 대신 동호회 채팅을 쓴다
    expect(screen.queryByRole('button', { name: '문의하기' })).not.toBeInTheDocument();
  });
});

describe('내 모임 / 동호회 관리', () => {
  const MY_CLUBS = [
    {
      id: 1, name: '잠실 셔틀콕즈', venue: { id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴' },
      member_count: 4, max_members: 30, my_role: 'admin', my_role_label: '회장', my_custom_role: null, my_status: 'approved',
      can_manage: true, pending_count: 2,
    },
    {
      id: 2, name: '성수 FC', venue: { id: 2, name: '성수 루프탑 풋살장', sport: '풋살' },
      member_count: 3, max_members: 16, my_role: 'member', my_role_label: '회원', my_status: 'approved',
      can_manage: false,
    },
  ];
  const MEMBERS = {
    club: { id: 1, name: '잠실 셔틀콕즈', venue_id: 1, venue_name: '잠실 배드민턴 체육관', sport: '배드민턴', max_members: 30, member_count: 2 },
    my_role: 'admin',
    my_role_label: '회장',
    my_custom_role: null,
    is_president: true,
    permissions: { manage_schedules: true, manage_members: true, manage_club: true },
    can_access_manage: true,
    pending: [
      { user_id: 2, nickname: '지영', bio: '풋살 3년차', role: 'member', custom_role_id: null, custom_role_name: null, role_label: '회원', status: 'pending', applied_at: '2026-11-18 01:00:00' },
      { user_id: 9, nickname: '새친구', bio: null, role: 'member', custom_role_id: null, custom_role_name: null, role_label: '회원', status: 'pending', applied_at: '2026-11-18 02:00:00' },
    ],
    members: [
      { user_id: 1, nickname: '민수', role: 'admin', custom_role_id: null, custom_role_name: null, role_label: '회장', status: 'approved', joined_at: '2026-09-01 10:00:00' },
      { user_id: 3, nickname: '현우', role: 'member', custom_role_id: 11, custom_role_name: '부회장', role_label: '부회장', status: 'approved', joined_at: '2026-09-05 10:00:00' },
    ],
  };

  beforeEach(() => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.endsWith('/api/me/clubs')) return Promise.resolve({ data: { clubs: MY_CLUBS } });
      if (url.endsWith('/members')) return Promise.resolve({ data: MEMBERS });
      if (url.endsWith('/roles')) return Promise.resolve({ data: { roles: [] } });
      return Promise.resolve({ data: VENUES });
    });
  });

  test('비로그인으로 내 모임 탭을 누르면 로그인 화면으로 간다', async () => {
    localStorage.clear();
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: '내 모임' }));
    expect(await screen.findByRole('button', { name: '로그인' })).toBeInTheDocument();
  });

  test('내 모임 탭: 동호회를 누르면 일정 화면으로, 관리 버튼을 누르면 회원 관리 화면으로 간다', async () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: '내 모임' }));

    expect(await screen.findByText('운영 중인 동호회')).toBeInTheDocument();
    expect(screen.getByText('가입한 동호회')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /성수 FC/ })).toHaveAttribute('href', '/clubs/2');
    const hrefs = screen.getAllByRole('link', { name: /잠실 셔틀콕즈/ }).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/clubs/1', '/clubs/1/manage']);

    fireEvent.click(screen.getByRole('link', { name: '잠실 셔틀콕즈 회원 관리, 가입 대기 2명' }));
    expect(await screen.findByText('신규 가입 대기')).toBeInTheDocument();
    expect(screen.getByText('기존 회원 목록')).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/members', {
      headers: { Authorization: `Bearer ${FAKE_TOKEN}` },
    });
  });

  test('승인을 누르면 PUT API를 호출하고 대기자가 회원 목록으로 옮겨간다', async () => {
    axios.put.mockResolvedValueOnce({
      data: {
        message: '가입을 승인했습니다.',
        member: { ...MEMBERS.pending[0], status: 'approved', joined_at: '2026-11-18 06:00:00' },
      },
    });
    renderApp('/clubs/1/manage');

    fireEvent.click(await screen.findByRole('button', { name: '지영 승인' }));

    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        'http://localhost:5001/api/clubs/1/members/2',
        { status: 'approved' },
        { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } }
      )
    );
    expect(await screen.findByRole('status')).toHaveTextContent('지영님의 가입을 승인했어요');
    expect(screen.queryByRole('button', { name: '지영 승인' })).not.toBeInTheDocument();
    expect(screen.getByText('기존 회원 목록').textContent).toContain('3');
  });

  test('거절은 확인창을 거치고, 취소하면 호출하지 않는다', async () => {
    renderApp('/clubs/1/manage');
    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(await screen.findByRole('button', { name: '새친구 거절' }));
    expect(axios.put).not.toHaveBeenCalled();

    axios.put.mockResolvedValueOnce({ data: { message: '가입을 거절했습니다.', member: { ...MEMBERS.pending[1], status: 'rejected' } } });
    fireEvent.click(screen.getByRole('button', { name: '새친구 거절' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        'http://localhost:5001/api/clubs/1/members/9',
        { status: 'rejected' },
        expect.anything()
      )
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: '새친구 거절' })).not.toBeInTheDocument());
  });

  test('관리 권한이 없으면 서버 안내를 보여준다', async () => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      return Promise.reject({ response: { status: 403, data: { error: '회장 또는 운영진만 이용할 수 있습니다.' } } });
    });
    renderApp('/clubs/2/manage');
    expect(await screen.findByText('회장 또는 운영진만 이용할 수 있습니다.')).toBeInTheDocument();
  });
});

describe('동호회 일정 & 참석 투표', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const base = {
    club_id: 1, description: '복식 위주', end_at: '2099-11-21 12:00:00', venue: { id: 1, name: '잠실 배드민턴 체육관', address: '서울 송파구' },
    fee: 5000, rsvp_deadline: null, created_by: { id: 1, nickname: '민수' },
  };
  const S1 = {
    ...base, id: 1, title: '토요 정기 운동', start_at: '2099-11-21 09:00:00', capacity: 20,
    counts: { attend: 2, maybe: 1, absent: 0 }, my_response: null,
    is_closed: false, close_reason: null, can_vote: true, can_attend: true,
  };
  const S5 = {
    ...base, id: 5, title: '평일 새벽 랠리', start_at: '2099-11-24 06:30:00', capacity: 2,
    counts: { attend: 2, maybe: 0, absent: 0 }, my_response: null,
    is_closed: true, close_reason: 'full', can_vote: true, can_attend: false,
  };
  const ATTENDEES = {
    attend: [{ user_id: 1, nickname: '민수' }, { user_id: 4, nickname: '서연' }],
    maybe: [{ user_id: 3, nickname: '현우' }],
    absent: [],
  };
  const listResponse = (canManage) => ({
    club: { id: 1, name: '잠실 셔틀콕즈', venue_id: 1, venue_name: '잠실 배드민턴 체육관', sport: '배드민턴', member_count: 5, max_members: 30 },
    my_role: canManage ? 'admin' : 'member',
    my_role_label: canManage ? '회장' : '회원',
    can_manage: canManage,
    can_access_manage: canManage,
    schedules: [S1, S5],
  });

  function mockGets(canManage = false) {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.includes('/api/clubs/1/schedules')) return Promise.resolve({ data: listResponse(canManage) });
      if (url.endsWith('/api/schedules/1')) return Promise.resolve({ data: { schedule: { ...S1, attendees: ATTENDEES } } });
      if (url.endsWith('/api/schedules/5')) return Promise.resolve({ data: { schedule: { ...S5, attendees: { ...ATTENDEES, maybe: [] } } } });
      if (url.endsWith('/api/venues')) return Promise.resolve({ data: VENUES });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
  }

  beforeEach(() => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
  });

  test('다가오는 일정을 카드로 보여준다 (날짜, 장소, 참석 인원, 마감 여부)', async () => {
    mockGets();
    renderApp('/clubs/1');
    expect(await screen.findByText('토요 정기 운동')).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/schedules?scope=upcoming', AUTH);
    expect(screen.getByText('모집중')).toBeInTheDocument();
    expect(screen.getByText('정원 마감')).toBeInTheDocument();
    expect(screen.getAllByText('잠실 배드민턴 체육관').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /토요 정기 운동 11월 21일/ })).toHaveTextContent('2 / 20명');
    // 일반 회원에게는 FAB가 없다
    expect(screen.queryByRole('link', { name: /새 일정 만들기/ })).not.toBeInTheDocument();
  });

  test('일정을 누르면 바텀시트가 열리고, 참석 투표 후 참석자 닉네임이 보인다', async () => {
    mockGets();
    axios.post.mockResolvedValueOnce({
      data: {
        message: '참석으로 투표했어요!',
        schedule: {
          ...S1, my_response: 'attend', counts: { attend: 3, maybe: 1, absent: 0 },
          attendees: { ...ATTENDEES, attend: [...ATTENDEES.attend, { user_id: 7, nickname: '테스터' }] },
        },
      },
    });
    renderApp('/clubs/1');
    fireEvent.click(await screen.findByRole('button', { name: /토요 정기 운동/ }));

    const sheet = await screen.findByRole('dialog');
    expect(await screen.findByText('투표하면 누가 오는지 볼 수 있어요 👀')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /참석/, pressed: false }));
    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith('http://localhost:5001/api/schedules/1/rsvp', { response: 'attend' }, AUTH)
    );

    const list = await screen.findByRole('list', { name: '참석자 목록' });
    expect(list).toHaveTextContent('민수');
    expect(list).toHaveTextContent('서연');
    expect(list).toHaveTextContent('테스터');
    expect(sheet).toHaveTextContent('미정: 현우');
    expect(screen.getByRole('button', { name: /참석/, pressed: true })).toBeInTheDocument();
    // 목록 카드도 갱신
    expect(screen.getByRole('button', { name: /토요 정기 운동 11월 21일/ })).toHaveTextContent('3 / 20명');
  });

  test('정원이 찬 일정은 참석 버튼이 비활성화되고 불참·미정만 누를 수 있다', async () => {
    mockGets();
    renderApp('/clubs/1');
    fireEvent.click(await screen.findByRole('button', { name: /평일 새벽 랠리/ }));
    expect(await screen.findByText('정원이 다 찼어요. 불참·미정으로만 응답할 수 있어요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^참석/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^불참/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^미정/ })).toBeEnabled();
  });

  test('정원이 찼어도 내 자리가 있으면(게스트로 확정된 뒤 회원이 된 경우) 참석을 누를 수 있다 (2026-12-27)', async () => {
    mockGets();
    const base = axios.get.getMockImplementation();
    axios.get.mockImplementation((url) =>
      url.endsWith('/api/schedules/5')
        ? Promise.resolve({ data: { schedule: { ...S5, can_attend: true, attendees: { ...ATTENDEES, maybe: [] } } } })
        : base(url)
    );
    renderApp('/clubs/1');
    fireEvent.click(await screen.findByRole('button', { name: /평일 새벽 랠리/ }));
    expect(await screen.findByRole('button', { name: /^참석/ })).toBeEnabled();
    expect(screen.queryByText('정원이 다 찼어요. 불참·미정으로만 응답할 수 있어요.')).not.toBeInTheDocument();
  });

  test('다른 일정을 연 뒤 앞 일정의 응답이 늦게 와도 지금 연 일정이 그대로 보인다 (2026-12-27)', async () => {
    mockGets();
    const base = axios.get.getMockImplementation();
    let answerFirst;
    axios.get.mockImplementation((url) =>
      url.endsWith('/api/schedules/1')
        ? new Promise((resolve) => {
            answerFirst = () => resolve({ data: { schedule: { ...S1, attendees: ATTENDEES } } });
          })
        : base(url)
    );
    renderApp('/clubs/1');
    fireEvent.click(await screen.findByRole('button', { name: /토요 정기 운동/ }));
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /평일 새벽 랠리/ }));
    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByRole('heading', { name: '평일 새벽 랠리' })).toBeInTheDocument();
    await act(async () => answerFirst());
    expect(within(sheet).getByRole('heading', { name: '평일 새벽 랠리' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('heading', { name: '토요 정기 운동' })).not.toBeInTheDocument();
  });

  test('회장에게는 새 일정 FAB가 보이고, 폼을 제출하면 일정 생성 API를 호출한 뒤 돌아온다', async () => {
    mockGets(true);
    axios.post.mockResolvedValueOnce({ data: { message: '새 일정이 등록되었습니다.', schedule: { id: 9 } } });
    renderApp('/clubs/1');

    fireEvent.click(await screen.findByRole('link', { name: /새 일정 만들기/ }));
    expect(await screen.findByLabelText('일정 제목 *')).toBeInTheDocument();
    // 기본은 동호회 장소. 장소 목록 전체를 미리 받지 않는다
    expect(await screen.findByTestId('selected-venue')).toHaveTextContent('잠실 배드민턴 체육관기본 장소');
    expect(axios.get.mock.calls.some(([u]) => u.endsWith('/api/venues'))).toBe(false);

    fireEvent.change(screen.getByLabelText('일정 제목 *'), { target: { value: '송년 번개' } });
    fireEvent.change(screen.getByLabelText('모임 날짜 *'), { target: { value: '2099-12-20' } });
    fireEvent.change(screen.getByLabelText('정원 (명)'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('참가비 (원)'), { target: { value: '10000' } });
    // '다른 장소 찾기' → 가까운 순 검색 결과에서 고르기
    fireEvent.click(screen.getByRole('button', { name: '다른 장소 찾기' }));
    fireEvent.click(await screen.findByRole('radio', { name: /성수 루프탑 풋살장/ }));
    expect(screen.getByTestId('selected-venue')).toHaveTextContent('성수 루프탑 풋살장');
    expect(screen.queryByRole('radiogroup', { name: '일정 장소' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '일정 등록하기' }));

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        'http://localhost:5001/api/clubs/1/schedules',
        {
          title: '송년 번개', start_at: '2099-12-20T19:00', end_at: '2099-12-20T21:00', venue_id: 2,
          capacity: 12, fee: 10000, rsvp_deadline: undefined, description: undefined,
        },
        AUTH
      )
    );
    expect(await screen.findByText('새 일정이 등록되었어요 🎉')).toBeInTheDocument();
    expect(await screen.findByText('다가오는 일정')).toBeInTheDocument();
  });

  test('일정 폼은 지난 시각이면 제출하지 않는다', async () => {
    mockGets(true);
    renderApp('/clubs/1/schedules/new');
    fireEvent.change(await screen.findByLabelText('일정 제목 *'), { target: { value: '과거 일정' } });
    fireEvent.change(screen.getByLabelText('모임 날짜 *'), { target: { value: '2020-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: '일정 등록하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('모임 시작 일시는 지금 이후여야 해요.');
    expect(axios.post).not.toHaveBeenCalled();
  });

  test('일반 회원이 폼 주소로 직접 들어오면 권한 안내를 보여준다', async () => {
    mockGets(false);
    renderApp('/clubs/1/schedules/new');
    expect(await screen.findByText('회장 또는 일정 관리 권한이 있는 운영진만 일정을 만들 수 있어요.')).toBeInTheDocument();
  });
});

describe('동호회 단체 채팅', () => {
  const { __state: socketState } = require('socket.io-client');
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const HISTORY = {
    room_id: 1,
    club: { id: 1, name: '잠실 셔틀콕즈', member_count: 5 },
    has_more: false,
    messages: [
      { id: 1, room_id: 1, type: 'system', content: '잠실 셔틀콕즈 단체방이 생성되었습니다.', created_at: '2026-09-01 10:00:00', sender: { id: 1, nickname: '민수' } },
      { id: 2, room_id: 1, type: 'text', content: '이번 주 토요일 9시 정기 운동 있습니다!', created_at: '2026-11-17 20:00:00', sender: { id: 1, nickname: '민수' } },
      { id: 3, room_id: 1, type: 'text', content: '저 참석할게요', created_at: '2026-11-17 20:05:00', sender: { id: 7, nickname: '테스터' } },
    ],
  };
  const lastSocket = () => socketState.sockets[socketState.sockets.length - 1];

  beforeEach(() => {
    socketState.sockets.length = 0;
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(ME));
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.includes('/api/clubs/1/chat/messages')) return Promise.resolve({ data: HISTORY });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
  });

  async function openChat() {
    renderApp('/clubs/1/chat');
    await screen.findByText('이번 주 토요일 9시 정기 운동 있습니다!');
    const socket = lastSocket();
    socket.responders['chat:join'] = () => ({ ok: true, roomId: 1 });
    act(() => socket.fire('connect'));
    await screen.findByText('회원 5명');
    return socket;
  }

  test('입장하면 이전 대화를 불러오고, 내 말풍선은 오른쪽(민트)·남의 말풍선은 왼쪽(회색, 프로필)으로 보여준다', async () => {
    const socket = await openChat();

    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/chat/messages?limit=50', AUTH);
    expect(socket.opts.auth).toEqual({ token: FAKE_TOKEN });
    expect(socket.emitted).toContainEqual({ ev: 'chat:join', payload: { clubId: 1 } });

    const others = screen.getByText('이번 주 토요일 9시 정기 운동 있습니다!');
    expect(others).toHaveClass('bg-gray-100');
    expect(others.closest('li')).toHaveTextContent('민수'); // 닉네임 + 프로필
    const mine = screen.getByText('저 참석할게요');
    expect(mine).toHaveClass('bg-brand-500');
    expect(mine.closest('li')).toHaveClass('justify-end');
    expect(screen.getByText('잠실 셔틀콕즈 단체방이 생성되었습니다.')).toBeInTheDocument(); // 시스템 메시지
    expect(screen.getByText('2026년 11월 17일 화요일')).toBeInTheDocument(); // 날짜 구분선
  });

  test('메시지를 보내면 소켓으로 전송하고, 서버 응답 후 확정된다', async () => {
    const socket = await openChat();
    socket.responders['chat:send'] = (p) => ({
      ok: true,
      message: { id: 10, room_id: 1, type: 'text', content: p.content, created_at: '2026-11-18 16:30:00', sender: { id: 7, nickname: '테스터' } },
    });

    fireEvent.change(screen.getByLabelText('메시지 입력'), { target: { value: '  안녕하세요!  ' } });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));

    const sent = socket.emitted.find((e) => e.ev === 'chat:send');
    expect(sent.payload).toMatchObject({ clubId: 1, content: '안녕하세요!' });
    expect(sent.payload.clientId).toBeTruthy();
    expect(await screen.findByText('안녕하세요!')).toHaveClass('bg-brand-500');
    expect(screen.getByLabelText('메시지 입력')).toHaveValue('');

    // 같은 메시지가 방 전체 브로드캐스트로 다시 와도 중복되지 않는다
    act(() =>
      socket.fire('chat:message', {
        id: 10, room_id: 1, type: 'text', content: '안녕하세요!', created_at: '2026-11-18 16:30:00',
        sender: { id: 7, nickname: '테스터' }, client_id: sent.payload.clientId,
      })
    );
    expect(screen.getAllByText('안녕하세요!')).toHaveLength(1);
  });

  test('다른 사람이 보낸 메시지가 실시간으로 왼쪽에 추가된다', async () => {
    const socket = await openChat();
    act(() =>
      socket.fire('chat:message', {
        id: 11, room_id: 1, type: 'text', content: '셔틀콕 제가 챙길게요', created_at: '2026-11-18 16:31:00',
        sender: { id: 4, nickname: '서연' }, client_id: null,
      })
    );
    const bubble = await screen.findByText('셔틀콕 제가 챙길게요');
    expect(bubble).toHaveClass('bg-gray-100');
    expect(within(bubble.closest('li')).getByText('서연')).toBeInTheDocument();
  });

  test('한글 조합 중 Enter는 전송하지 않고, 조합이 끝난 Enter는 전송한다', async () => {
    const socket = await openChat();
    const input = screen.getByLabelText('메시지 입력');
    fireEvent.change(input, { target: { value: '안녕' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(socket.emitted.some((e) => e.ev === 'chat:send')).toBe(false);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(socket.emitted.filter((e) => e.ev === 'chat:send')).toHaveLength(1);
  });

  test('전송에 실패하면 실패 표시와 다시 보내기 버튼을 보여준다', async () => {
    const socket = await openChat();
    socket.responders['chat:send'] = () => ({ ok: false, error: '메시지를 보내지 못했습니다.' });
    fireEvent.change(screen.getByLabelText('메시지 입력'), { target: { value: '실패할 메시지' } });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));
    expect(await screen.findByRole('button', { name: '다시 보내기' })).toBeInTheDocument();
  });

  test('승인된 회원이 아니면(403) 채팅을 볼 수 없다', async () => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      return Promise.reject({ response: { status: 403, data: { error: '동호회 회원만 이용할 수 있습니다.' } } });
    });
    renderApp('/clubs/1/chat');
    expect(await screen.findByText('동호회 회원만 이용할 수 있습니다.')).toBeInTheDocument();
    expect(screen.queryByLabelText('메시지 입력')).not.toBeInTheDocument();
  });

  test('끊긴 동안 50개 넘게 쌓였으면 중간이 빠진 채 이어 붙이지 않고, 이전 대화 더보기로 빠짐없이 볼 수 있다', async () => {
    const socket = await openChat();
    const later = (from, to) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({
        id: from + i, room_id: 1, type: 'text', content: `밀린 메시지 ${from + i}`, created_at: '2026-11-18 09:00:00', sender: { id: 4, nickname: '서연' },
      }));
    axios.get.mockImplementation((url) => {
      if (url.includes('before=31')) return Promise.resolve({ data: { ...HISTORY, messages: [...HISTORY.messages, ...later(4, 30)], has_more: false } });
      if (url.includes('/api/clubs/1/chat/messages')) return Promise.resolve({ data: { ...HISTORY, messages: later(31, 80), has_more: true } });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
    act(() => socket.fire('disconnect'));
    act(() => socket.fire('connect'));
    expect(await screen.findByText('밀린 메시지 80')).toBeInTheDocument();
    // 4~30번이 빠졌다는 표시 없이 3번 바로 다음에 31번이 붙으면 안 된다
    expect(screen.queryByText('저 참석할게요')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '이전 대화 더보기' }));
    expect(await screen.findByText('밀린 메시지 4')).toBeInTheDocument();
    expect(screen.getByText('저 참석할게요')).toBeInTheDocument();
    expect(screen.getByText('밀린 메시지 30')).toBeInTheDocument();
  });

  test('화면을 나가면 소켓 연결을 끊는다', async () => {
    const socket = await openChat();
    fireEvent.click(screen.getByRole('button', { name: '뒤로가기' }));
    await waitFor(() => expect(socket.disconnected).toBe(true));
    expect(socket.emitted).toContainEqual({ ev: 'chat:leave', payload: { clubId: 1 } });
  });
});

describe('동호회 만들기', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const VENUE_LIST = [
    { id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴', address: '서울 송파구 올림픽로 25' },
    { id: 4, name: '반포 한강 농구장', sport: '농구', address: '서울 서초구 신반포로11길 40' },
  ];
  const NEW_CLUB_DETAIL = {
    club: { id: 9, name: '반포 나이트 농구', venue_id: 4, venue_name: '반포 한강 농구장', sport: '농구', member_count: 1, max_members: 15 },
    my_role: 'admin',
    my_role_label: '회장',
    can_manage: true,
    schedules: [],
  };

  beforeEach(() => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(ME));
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.endsWith('/api/me/clubs')) return Promise.resolve({ data: { clubs: [] } });
      if (url.endsWith('/api/venues')) return Promise.resolve({ data: VENUE_LIST });
      if (url.includes('/api/clubs/9/schedules')) return Promise.resolve({ data: NEW_CLUB_DETAIL });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
  });

  test('내 모임 화면의 FAB를 누르면 개설 폼(/clubs/new)으로 이동한다', async () => {
    renderApp('/my-clubs');
    fireEvent.click(await screen.findByRole('link', { name: /새 동호회 만들기/ }));
    expect(await screen.findByRole('radiogroup', { name: '주 활동 장소' })).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: /반포 한강 농구장/ })).toBeInTheDocument();
  });

  test('장소를 고르고 이름·소개를 입력하면 개설 API를 호출하고, 새 동호회 상세로 이동한다', async () => {
    axios.post.mockResolvedValueOnce({
      data: { message: '동호회가 개설되었습니다.', club: { id: 9, name: '반포 나이트 농구', venue_id: 4, my_role: 'admin' } },
    });
    renderApp('/clubs/new');

    fireEvent.click(await screen.findByRole('radio', { name: /반포 한강 농구장/ }));
    expect(screen.getByRole('radio', { name: /반포 한강 농구장/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.change(screen.getByLabelText('동호회 이름'), { target: { value: ' 반포 나이트 농구 ' } });
    fireEvent.change(screen.getByLabelText('한 줄 소개'), { target: { value: '퇴근 후 한강에서 농구해요' } });
    // 정원·월 회비는 '선택 정보'에 접혀 있다
    const extra = screen.getByRole('button', { name: /선택 정보/ });
    expect(extra).toHaveAttribute('aria-expanded', 'false');
    expect(extra).toHaveTextContent('정원 제한 없음 · 회비 없음');
    expect(screen.queryByLabelText('정원 (명)')).not.toBeInTheDocument();
    fireEvent.click(extra);
    fireEvent.change(screen.getByLabelText('정원 (명)'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: '동호회 개설하기' }));

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        'http://localhost:5001/api/clubs',
        {
          venue_id: 4, name: '반포 나이트 농구', description: '퇴근 후 한강에서 농구해요',
          skill_level: undefined, activity_time: undefined, max_members: 15, monthly_fee: undefined,
        },
        AUTH
      )
    );
    // 새 동호회 상세 화면 + 회장 권한(FAB) + 개설 완료 안내
    expect(await screen.findByText("'반포 나이트 농구' 동호회가 개설되었어요 🎉")).toBeInTheDocument();
    expect(await screen.findByText('다가오는 일정')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /새 일정 만들기/ })).toBeInTheDocument();
  });

  test('실력 빠른 선택을 누르면 실력 칸에 들어가고, 다시 누르면 지워진다', async () => {
    renderApp('/clubs/new');
    const presets = await screen.findByRole('group', { name: '실력 빠른 선택' });
    fireEvent.click(within(presets).getByRole('button', { name: '초보~중수' }));
    expect(screen.getByLabelText('실력')).toHaveValue('초보~중수');
    expect(within(presets).getByRole('button', { name: '초보~중수' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('실력'), { target: { value: 'C조 이상' } }); // 직접 적어도 된다
    expect(within(presets).getByRole('button', { name: '초보~중수' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(within(presets).getByRole('button', { name: '누구나' }));
    fireEvent.click(within(presets).getByRole('button', { name: '누구나' }));
    expect(screen.getByLabelText('실력')).toHaveValue('');
  });

  test('장소를 고르지 않거나 이름이 짧으면 제출하지 않는다', async () => {
    renderApp('/clubs/new');
    await screen.findByRole('radio', { name: /잠실 배드민턴 체육관/ });

    fireEvent.click(screen.getByRole('button', { name: '동호회 개설하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('주 활동 장소를 선택해 주세요.');

    fireEvent.click(screen.getByRole('radio', { name: /잠실 배드민턴 체육관/ }));
    fireEvent.change(screen.getByLabelText('동호회 이름'), { target: { value: 'a' } });
    fireEvent.change(screen.getByLabelText('한 줄 소개'), { target: { value: '소개' } });
    fireEvent.click(screen.getByRole('button', { name: '동호회 개설하기' }));
    expect(screen.getByRole('alert')).toHaveTextContent('동호회 이름은 2~30자로 입력해 주세요.');
    expect(axios.post).not.toHaveBeenCalled();
  });

  test('종목 칩으로 장소 목록을 거를 수 있다', async () => {
    renderApp('/clubs/new');
    await screen.findByRole('radio', { name: /잠실 배드민턴 체육관/ });
    fireEvent.click(screen.getByRole('button', { name: /농구/ }));
    expect(screen.queryByRole('radio', { name: /잠실 배드민턴 체육관/ })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /반포 한강 농구장/ })).toBeInTheDocument();
  });

  test('장소 목록은 내 동네에서 가까운 순으로 30곳만 받고, 거리를 함께 보여 준다', async () => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.endsWith('/api/venues'))
        return Promise.resolve({
          data: [{ ...VENUE_LIST[0], distance_km: 1.23 }, { ...VENUE_LIST[1], distance_km: 9.8 }],
          headers: { 'x-venues-truncated': '1' },
        });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
    renderApp('/clubs/new');
    expect(await screen.findByRole('radio', { name: /잠실 배드민턴 체육관/ })).toHaveTextContent('1.2km');
    expect(screen.getByRole('radio', { name: /반포 한강 농구장/ })).toHaveTextContent('9.8km');
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/venues', { params: { near: '37.5133,127.1001', limit: 30 } });
    expect(screen.getByText('송파구 잠실동에서 가까운 순')).toBeInTheDocument();
    expect(screen.getByText(/가까운 30곳만 보여 드려요/)).toBeInTheDocument();
  });

  test('검색어와 종목 칩을 서버 검색 조건으로 보낸다', async () => {
    renderApp('/clubs/new');
    await screen.findByRole('radio', { name: /잠실 배드민턴 체육관/ });

    fireEvent.change(screen.getByLabelText('장소 검색'), { target: { value: ' 반포 ' } });
    await waitFor(() =>
      expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/venues', {
        params: { near: '37.5133,127.1001', q: '반포', limit: 30 },
      })
    );
    expect(await screen.findByText("'반포' 검색 결과 · 송파구 잠실동에서 가까운 순")).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '농구' }));
    await waitFor(() =>
      expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/venues', {
        params: { near: '37.5133,127.1001', q: '반포', sport: '농구', limit: 30 },
      })
    );
  });

  test('고른 장소는 검색 결과에서 빠져도 선택된 채로 남는다', async () => {
    renderApp('/clubs/new');
    fireEvent.click(await screen.findByRole('radio', { name: /반포 한강 농구장/ }));
    axios.get.mockImplementation((url) => (url.endsWith('/api/venues') ? Promise.resolve({ data: [] }) : Promise.reject(new Error(url))));
    fireEvent.change(screen.getByLabelText('장소 검색'), { target: { value: '없는장소' } });
    expect(await screen.findByText("'없는장소'에 맞는 장소가 없어요. 다른 이름이나 주소로 찾아보세요.")).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /반포 한강 농구장/ })).toHaveAttribute('aria-checked', 'true');
  });

  test('서버가 거절하면(중복 이름 등) 안내 문구를 보여준다', async () => {
    axios.post.mockRejectedValueOnce({ response: { status: 409, data: { error: '같은 장소에 같은 이름의 동호회가 이미 있어요.' } } });
    renderApp('/clubs/new');
    fireEvent.click(await screen.findByRole('radio', { name: /반포 한강 농구장/ }));
    fireEvent.change(screen.getByLabelText('동호회 이름'), { target: { value: '반포 3on3' } });
    fireEvent.change(screen.getByLabelText('한 줄 소개'), { target: { value: '한강 농구' } });
    fireEvent.click(screen.getByRole('button', { name: '동호회 개설하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('같은 장소에 같은 이름의 동호회가 이미 있어요.');
  });

  test('비로그인 상태로 개설 폼에 들어오면 로그인 화면으로 보낸다', async () => {
    localStorage.clear();
    renderApp('/clubs/new');
    expect(await screen.findByRole('button', { name: '로그인' })).toBeInTheDocument();
  });
});

describe('동호회 개설 + 장소 직접 등록 (카카오맵)', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const VENUE_LIST = [
    { id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴', address: '서울 송파구 올림픽로 25' },
    { id: 4, name: '반포 한강 농구장', sport: '농구', address: '서울 서초구 신반포로11길 40' },
  ];
  const detail = (venueStatus) => ({
    club: { id: 12, name: '석촌 콕콕', venue_id: 7, venue_name: '석촌호수 야외 배드민턴장', venue_status: venueStatus, sport: '배드민턴', member_count: 1, max_members: null },
    my_role: 'admin',
    my_role_label: '회장',
    can_manage: true,
    schedules: [],
  });

  /** 카카오맵 SDK 흉내: 지도 이동/클릭 이벤트를 테스트에서 직접 발생시킬 수 있다 */
  function installFakeKakao() {
    const state = { map: null, marker: null, listeners: {}, geocodeCalls: [], searches: [] };
    class LatLng {
      constructor(lat, lng) {
        this.lat = lat;
        this.lng = lng;
      }
      getLat() {
        return this.lat;
      }
      getLng() {
        return this.lng;
      }
    }
    class FakeMap {
      constructor(el, opts) {
        this.center = opts.center;
        state.map = this;
      }
      getCenter() {
        return this.center;
      }
      setCenter(c) {
        this.center = c;
        state.listeners.center_changed?.();
        state.listeners.idle?.();
      }
      panTo(c) {
        this.setCenter(c);
      }
      setLevel(level) {
        this.level = level;
      }
    }
    class FakeMarker {
      constructor({ position }) {
        this.position = position;
        state.marker = this;
      }
      setPosition(p) {
        this.position = p;
      }
    }
    window.kakao = {
      maps: {
        load: (cb) => cb(),
        LatLng,
        Map: FakeMap,
        Marker: FakeMarker,
        event: {
          addListener: (target, type, handler) => {
            state.listeners[type] = handler;
          },
        },
        services: {
          Status: { OK: 'OK', ZERO_RESULT: 'ZERO_RESULT' },
          Geocoder: class {
            coord2Address(lng, lat, cb) {
              state.geocodeCalls.push([lat, lng]);
              cb([{ road_address: { address_name: `서울 송파구 테스트로 ${Math.round(lat * 1000) % 100}` } }], 'OK');
            }
            addressSearch(query, cb) {
              state.searches.push(['address', query]);
              if (query === '올림픽로 25') {
                cb([{ address_name: '서울 송파구 잠실동 10', road_address: { address_name: '서울 송파구 올림픽로 25', building_name: '잠실종합운동장' }, address: { address_name: '서울 송파구 잠실동 10' }, x: '127.0736', y: '37.515' }], 'OK');
              } else cb([], 'ZERO_RESULT');
            }
          },
          Places: class {
            keywordSearch(query, cb, opts) {
              state.searches.push(['keyword', query, opts]);
              if (query === '잠실종합운동장') {
                cb(
                  Array.from({ length: 7 }, (_, i) => ({
                    id: String(i + 1),
                    place_name: i === 0 ? '잠실종합운동장' : `잠실종합운동장 ${i}번 시설`,
                    road_address_name: i === 0 ? '서울 송파구 올림픽로 25' : `서울 송파구 올림픽로 ${25 + i}`,
                    address_name: `서울 송파구 잠실동 ${10 + i}`,
                    category_name: '스포츠,레저 > 운동장',
                    x: String(127.0736 + i * 0.001),
                    y: String(37.515 + i * 0.001),
                  })).slice(0, opts?.size || 15),
                  'OK'
                );
              } else if (query === '올림픽로 25') {
                // 주소 검색과 같은 좌표 → 중복 제거 대상
                cb([{ id: '99', place_name: '잠실종합운동장', road_address_name: '서울 송파구 올림픽로 25', address_name: '서울 송파구 잠실동 10', x: '127.0736', y: '37.515' }], 'OK');
              } else cb([], 'ZERO_RESULT');
            }
          },
        },
      },
    };
    return { state, LatLng };
  }

  beforeEach(() => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(ME));
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.endsWith('/api/venues')) return Promise.resolve({ data: VENUE_LIST });
      if (url.includes('/api/clubs/12/schedules')) return Promise.resolve({ data: detail('pending') });
      if (url.endsWith('/api/me/clubs'))
        return Promise.resolve({
          data: {
            clubs: [
              { id: 12, name: '석촌 콕콕', venue: { id: 7, name: '석촌호수 야외 배드민턴장', sport: '배드민턴', status: 'pending' },
                member_count: 1, max_members: null, my_role: 'admin', my_role_label: '회장', my_status: 'approved', can_manage: true, pending_count: 0 },
              { id: 2, name: '성수 FC', venue: { id: 2, name: '성수 루프탑 풋살장', sport: '풋살', status: 'approved' },
                member_count: 3, max_members: 16, my_role: 'member', my_role_label: '회원', my_status: 'approved', can_manage: false },
            ],
          },
        });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
  });

  afterEach(() => {
    delete window.kakao;
  });

  test('마이페이지에는 더 이상 별도의 장소 제보 메뉴가 없다', async () => {
    renderApp('/my');
    expect(await screen.findByRole('button', { name: '로그아웃' })).toBeInTheDocument();
    expect(screen.queryByText(/장소 제보하기/)).not.toBeInTheDocument();
  });

  test("'찾는 장소가 없나요? 직접 등록하기'를 누르면 지도와 장소 입력 폼이 펼쳐진다", async () => {
    installFakeKakao();
    renderApp('/clubs/new');
    fireEvent.click(await screen.findByRole('button', { name: /찾는 장소가 없나요\? 직접 등록하기/ }));

    expect(await screen.findByTestId('kakao-map')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /직접 등록하기/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('장소 이름')).toBeInTheDocument();
    expect(screen.getByLabelText('종목')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: '주 활동 장소' })).not.toBeInTheDocument();
    // 기본 중심 좌표와 주소가 자동으로 채워진다
    expect(screen.getByTestId('picked-coords')).toHaveTextContent('위도 37.51330 · 경도 127.10010');
    expect(screen.getByLabelText('장소 주소')).toHaveValue('서울 송파구 테스트로 13');
  });

  test('핀을 꽂은 뒤 목록 탭에 다녀와도 고른 위치와 주소가 그대로다', async () => {
    const { state, LatLng } = installFakeKakao();
    renderApp('/clubs/new');
    fireEvent.click(await screen.findByRole('tab', { name: /직접 등록하기/ }));
    await screen.findByTestId('picked-coords');
    act(() => state.listeners.click({ latLng: new LatLng(35.1796, 129.0756) })); // 부산
    fireEvent.change(screen.getByLabelText('장소 주소'), { target: { value: '부산 연제구 중앙대로 1001' } });
    fireEvent.click(screen.getByRole('tab', { name: /목록에서 고르기/ }));
    fireEvent.click(screen.getByRole('tab', { name: /직접 등록하기/ }));
    act(() => state.listeners.idle()); // 실제 지도는 처음 그린 뒤에도 idle 을 한 번 더 보낸다
    expect(await screen.findByTestId('picked-coords')).toHaveTextContent('위도 35.17960 · 경도 129.07560');
    expect(state.marker.position.getLat()).toBe(35.1796);
    expect(screen.getByLabelText('장소 주소')).toHaveValue('부산 연제구 중앙대로 1001');
  });

  test('지도에 핀을 꽂고 장소+동호회 정보를 한 번에 제출하면 new_venue와 함께 개설되고, 상세에 승인 대기 배너가 뜬다', async () => {
    const { state, LatLng } = installFakeKakao();
    axios.post.mockResolvedValueOnce({
      data: {
        message: '동호회가 개설되었습니다. 장소는 관리자 승인 후 지도에 공개됩니다.',
        club: { id: 12, name: '석촌 콕콕', venue_id: 7, venue_status: 'pending', my_role: 'admin' },
      },
    });
    renderApp('/clubs/new');
    fireEvent.click(await screen.findByRole('tab', { name: /직접 등록하기/ }));
    await screen.findByTestId('picked-coords');

    act(() => state.listeners.click({ latLng: new LatLng(37.508891, 127.100312) }));
    expect(state.marker.position.getLat()).toBe(37.508891);

    fireEvent.change(screen.getByLabelText('장소 이름'), { target: { value: '석촌호수 야외 배드민턴장' } });
    fireEvent.change(screen.getByLabelText('종목'), { target: { value: '배드민턴' } });
    fireEvent.change(screen.getByLabelText(/장소 설명/), { target: { value: '우레탄 바닥' } });
    fireEvent.change(screen.getByLabelText('동호회 이름'), { target: { value: '석촌 콕콕' } });
    fireEvent.change(screen.getByLabelText('한 줄 소개'), { target: { value: '석촌호수에서 배드민턴' } });
    fireEvent.click(screen.getByRole('button', { name: '동호회 개설하기' }));

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        'http://localhost:5001/api/clubs',
        {
          new_venue: {
            name: '석촌호수 야외 배드민턴장', sport: '배드민턴', address: '서울 송파구 테스트로 9',
            lat: 37.508891, lng: 127.100312, description: '우레탄 바닥',
          },
          name: '석촌 콕콕', description: '석촌호수에서 배드민턴',
          skill_level: undefined, activity_time: undefined, max_members: undefined, monthly_fee: undefined,
        },
        AUTH
      )
    );
    expect(await screen.findByText(/장소는 승인 후 지도에 공개돼요/)).toBeInTheDocument();
    const banner = await screen.findByText('장소 승인 대기 중');
    expect(banner.closest('[role=status]')).toHaveTextContent('승인 후 지도에 공개됩니다');
  });

  test('직접 등록 모드에서 위치/종목이 없으면 제출하지 않는다', async () => {
    renderApp('/clubs/new'); // 카카오 SDK 없음 → 위치 선택 불가
    fireEvent.click(await screen.findByRole('tab', { name: /직접 등록하기/ }));
    expect(await screen.findByText('카카오맵을 불러오지 못했어요')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('동호회 이름'), { target: { value: '테스트 클럽' } });
    fireEvent.change(screen.getByLabelText('한 줄 소개'), { target: { value: '소개' } });
    fireEvent.click(screen.getByRole('button', { name: '동호회 개설하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('지도에서 장소 위치를 선택해 주세요.');
    expect(axios.post).not.toHaveBeenCalled();
  });

  test('이미 등록된 장소를 직접 등록하려 하면 목록 모드로 돌아가 그 장소를 골라 준다', async () => {
    const { state, LatLng } = installFakeKakao();
    axios.post.mockRejectedValueOnce({
      response: { status: 409, data: { error: '이미 등록된 장소예요. 목록에서 선택해 주세요.', existing_venue: { id: 1, name: '잠실 배드민턴 체육관' } } },
    });
    renderApp('/clubs/new');
    fireEvent.click(await screen.findByRole('tab', { name: /직접 등록하기/ }));
    await screen.findByTestId('picked-coords');
    act(() => state.listeners.click({ latLng: new LatLng(37.5155, 127.0731) }));
    fireEvent.change(screen.getByLabelText('장소 이름'), { target: { value: '잠실 배드민턴 체육관' } });
    fireEvent.change(screen.getByLabelText('종목'), { target: { value: '배드민턴' } });
    fireEvent.change(screen.getByLabelText('동호회 이름'), { target: { value: '잠실 새 클럽' } });
    fireEvent.change(screen.getByLabelText('한 줄 소개'), { target: { value: '소개' } });
    fireEvent.click(screen.getByRole('button', { name: '동호회 개설하기' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('이미 등록된 장소라 목록에서 선택해 두었어요');
    expect(screen.getByRole('radio', { name: /잠실 배드민턴 체육관/ })).toHaveAttribute('aria-checked', 'true');
  });

  test("'내 모임' 목록에서 장소 승인 대기 중인 동호회에 뱃지를 보여준다", async () => {
    renderApp('/my-clubs');
    const pendingRow = (await screen.findByText('석촌 콕콕')).closest('li');
    expect(within(pendingRow).getByText('장소 승인 대기 중')).toBeInTheDocument();
    const approvedRow = screen.getByText('성수 FC').closest('li');
    expect(within(approvedRow).queryByText(/장소 승인 대기 중/)).not.toBeInTheDocument();
  });

  test('승인된 장소의 동호회 상세에는 승인 대기 배너가 없다', async () => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      return Promise.resolve({ data: detail('approved') });
    });
    renderApp('/clubs/12');
    expect(await screen.findByText('다가오는 일정')).toBeInTheDocument();
    expect(screen.queryByText('장소 승인 대기 중')).not.toBeInTheDocument();
  });

  describe('지도 검색 (주소·장소명)', () => {
    async function openNewVenue() {
      const kakao = installFakeKakao();
      renderApp('/clubs/new');
      fireEvent.click(await screen.findByRole('tab', { name: /직접 등록하기/ }));
      await screen.findByTestId('picked-coords');
      return kakao;
    }
    const search = (q) => {
      fireEvent.change(screen.getByLabelText('주소 또는 장소명 검색'), { target: { value: q } });
      fireEvent.click(screen.getByRole('button', { name: '검색' }));
    };

    test('지도 위에 검색창이 있고, 키워드 검색 결과를 최대 5개 드롭다운으로 보여준다', async () => {
      const { state } = await openNewVenue();
      expect(screen.getByPlaceholderText('주소 또는 장소명 검색 (예: 잠실종합운동장)')).toBeInTheDocument();
      search('잠실종합운동장');

      const list = await screen.findByRole('listbox', { name: '검색 결과' });
      expect(within(list).getAllByRole('option')).toHaveLength(5);
      expect(list).toHaveTextContent('잠실종합운동장');
      expect(list).toHaveTextContent('서울 송파구 올림픽로 25');
      // Places(키워드)와 Geocoder(주소)를 모두 사용
      expect(state.searches.map((x) => x[0]).sort()).toEqual(['address', 'keyword']);
    });

    test('결과를 누르면 지도 중심·핀이 이동하고 좌표·주소·장소명(비어 있을 때)이 자동 입력된다', async () => {
      const { state } = await openNewVenue();
      search('잠실종합운동장');
      fireEvent.click(await screen.findByRole('button', { name: /^잠실종합운동장\s*운동장/ }));

      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(state.map.getCenter().getLat()).toBeCloseTo(37.515);
      expect(state.marker.position.getLng()).toBeCloseTo(127.0736);
      expect(screen.getByTestId('picked-coords')).toHaveTextContent('위도 37.51500 · 경도 127.07360');
      // 역지오코딩(테스트로 15)으로 덮어쓰지 않고 검색 결과 주소를 그대로 사용
      expect(screen.getByLabelText('장소 주소')).toHaveValue('서울 송파구 올림픽로 25');
      expect(screen.getByLabelText('장소 이름')).toHaveValue('잠실종합운동장');
    });

    test('검색 후에도 지도를 터치/드래그해서 핀 위치를 미세 조정할 수 있다', async () => {
      const { state, LatLng } = await openNewVenue();
      search('잠실종합운동장');
      fireEvent.click(await screen.findByRole('button', { name: /^잠실종합운동장\s*운동장/ }));

      act(() => state.listeners.click({ latLng: new LatLng(37.5153, 127.0741) }));
      expect(screen.getByTestId('picked-coords')).toHaveTextContent('위도 37.51530 · 경도 127.07410');
      expect(state.marker.position.getLat()).toBe(37.5153);
      // 미세 조정 시에는 다시 역지오코딩으로 주소 갱신
      expect(screen.getByLabelText('장소 주소')).toHaveValue('서울 송파구 테스트로 15');
      // 장소명은 그대로 유지
      expect(screen.getByLabelText('장소 이름')).toHaveValue('잠실종합운동장');
    });

    test('이미 입력한 장소명은 검색 결과로 덮어쓰지 않는다', async () => {
      await openNewVenue();
      fireEvent.change(screen.getByLabelText('장소 이름'), { target: { value: '우리 동네 코트' } });
      search('잠실종합운동장');
      fireEvent.click(await screen.findByRole('button', { name: /^잠실종합운동장\s*운동장/ }));
      expect(screen.getByLabelText('장소 이름')).toHaveValue('우리 동네 코트');
      expect(screen.getByLabelText('장소 주소')).toHaveValue('서울 송파구 올림픽로 25');
    });

    test('주소 검색 결과도 보여주고, 같은 좌표의 키워드 결과와 중복되지 않는다', async () => {
      await openNewVenue();
      search('올림픽로 25');
      const list = await screen.findByRole('listbox', { name: '검색 결과' });
      expect(within(list).getAllByRole('option')).toHaveLength(1);
      expect(list).toHaveTextContent('주소');
      expect(list).toHaveTextContent('잠실종합운동장');
    });

    test('검색창에서 Enter는 검색만 하고 동호회 폼을 제출하지 않는다', async () => {
      await openNewVenue();
      const input = screen.getByLabelText('주소 또는 장소명 검색');
      fireEvent.change(input, { target: { value: '잠실종합운동장' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(await screen.findByRole('listbox', { name: '검색 결과' })).toBeInTheDocument();
      expect(axios.post).not.toHaveBeenCalled();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    test('결과가 없으면 안내 문구를 보여준다', async () => {
      await openNewVenue();
      search('없는장소이름xyz');
      expect(await screen.findByText(/검색 결과가 없어요/)).toBeInTheDocument();
    });
  });
});

describe('최고 관리자 백오피스', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const ADMIN = { ...ME, id: 8, nickname: '관리자', email: 'admin@test.com', is_admin: true };
  const STATS = { users: 8, clubs: 9, venues: { total: 9, approved: 6, pending: 2, rejected: 1 } };
  const PENDING = [
    { id: 7, name: '코드아이티 체육관', sport: '농구', address: '서울 성동구', lat: 37.54, lng: 127.05, status: 'pending', club_count: 1,
      submitted_by: { id: 1, nickname: '민수', email: 'minsu@test.com' }, created_at: '2026-11-18 07:00:00' },
    { id: 9, name: '한강 뚝섬 농구장', sport: '농구', address: '서울 광진구', lat: 37.53, lng: 127.07, status: 'pending', club_count: 0,
      submitted_by: { id: 6, nickname: '유나', email: 'yuna@test.com' }, created_at: '2026-11-18 08:00:00' },
  ];
  const COUNTS = { pending: 2, approved: 6, rejected: 1, all: 9 };
  const detailOf = (v) => ({ ...v, phone: null, description: '우레탄 바닥', clubs: v.club_count ? [{ id: 20, name: '코드아이티 동호회', owner_nickname: '민수', member_count: 1 }] : [] });
  const CLUBS = [
    { id: 1, name: '잠실 셔틀콕즈', recruit_status: 'recruiting', is_public: true, max_members: 30, member_count: 4, pending_count: 2, schedule_count: 3,
      venue: { id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴', status: 'approved' }, owner: { id: 1, nickname: '민수', email: 'minsu@test.com' }, created_at: '2026-09-01 01:00:00' },
    { id: 20, name: '코드아이티 동호회', recruit_status: 'recruiting', is_public: true, max_members: null, member_count: 1, pending_count: 0, schedule_count: 0,
      venue: { id: 7, name: '코드아이티 체육관', sport: '농구', status: 'pending' }, owner: { id: 1, nickname: '민수', email: 'minsu@test.com' }, created_at: '2026-11-18 07:00:00' },
  ];
  const USERS = [
    { id: 8, nickname: '관리자', email: 'admin@test.com', created_at: '2026-11-18 08:00:00', is_admin: true, club_count: 0, owned_club_count: 0 },
    { id: 6, nickname: '유나', email: 'yuna@test.com', created_at: '2026-11-18 04:00:00', is_admin: false, club_count: 2, owned_club_count: 1 },
  ];

  function mockAdminApi(me = ADMIN) {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: me } });
      if (url.endsWith('/api/admin/stats')) return Promise.resolve({ data: STATS });
      if (url.includes('/api/admin/venues?status=pending')) return Promise.resolve({ data: { venues: PENDING, counts: COUNTS } });
      if (url.includes('/api/admin/venues?status=')) return Promise.resolve({ data: { venues: [], counts: COUNTS } });
      const m = url.match(/\/api\/admin\/venues\/(\d+)$/);
      if (m) return Promise.resolve({ data: { venue: detailOf(PENDING.find((v) => v.id === Number(m[1]))) } });
      if (url.endsWith('/api/admin/clubs')) return Promise.resolve({ data: { clubs: CLUBS } });
      if (url.endsWith('/api/admin/users')) return Promise.resolve({ data: { users: USERS } });
      return Promise.resolve({ data: VENUES });
    });
  }

  function loginAs(user) {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(user));
  }

  test('일반 회원이 /admin에 들어오면 알림 후 메인으로 돌려보낸다', async () => {
    loginAs(ME);
    mockAdminApi(ME);
    renderApp('/admin');
    expect(await screen.findByText('다가오는 번개 모임')).toBeInTheDocument();
    expect(window.alert).toHaveBeenCalledWith('최고 관리자만 접근할 수 있는 페이지예요.');
    expect(screen.queryByText('SUPER ADMIN')).not.toBeInTheDocument();
  });

  test('저장된 프로필이 예전 것이어도 서버가 관리자라고 확인하면 들어갈 수 있다', async () => {
    loginAs(ME); // localStorage 에는 is_admin 없음
    mockAdminApi(ADMIN); // 서버는 관리자
    renderApp('/admin');
    expect(await screen.findByText('SUPER ADMIN')).toBeInTheDocument();
    expect(window.alert).not.toHaveBeenCalled();
  });

  test('비로그인으로 /admin에 들어오면 로그인 화면으로 보낸다', async () => {
    renderApp('/admin');
    expect(await screen.findByRole('button', { name: '로그인' })).toBeInTheDocument();
  });

  test('마이페이지의 관리자 진입 버튼은 최고 관리자에게만 보인다', async () => {
    loginAs(ME);
    mockAdminApi(ME);
    const { unmount } = renderApp('/my');
    expect(await screen.findByRole('button', { name: '로그아웃' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /최고 관리자 페이지/ })).not.toBeInTheDocument();
    unmount();

    loginAs(ADMIN);
    mockAdminApi(ADMIN);
    renderApp('/my');
    fireEvent.click(await screen.findByRole('link', { name: /최고 관리자 페이지/ }));
    expect(await screen.findByRole('heading', { name: '대시보드' })).toBeInTheDocument();
  });

  test('대시보드: 지표 카드 4개(승인 대기 강조)와 최근 승인 대기 목록', async () => {
    loginAs(ADMIN);
    mockAdminApi();
    renderApp('/admin');
    expect(await screen.findByRole('link', { name: '전체 회원 8' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '전체 동호회 9' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '전체 장소 9' })).toBeInTheDocument();
    const pendingCard = screen.getByRole('link', { name: '승인 대기 장소 2' });
    expect(pendingCard).toHaveClass('ring-amber-300');
    expect(await screen.findByRole('link', { name: /코드아이티 체육관.*검수하기/ })).toHaveAttribute('href', '/admin/venues?status=pending&id=7');
    // 사이드바 승인 대기 뱃지
    expect(screen.getByLabelText('승인 대기 2건')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /서비스로 돌아가기/ })).toHaveAttribute('href', '/');
  });

  test('장소 검수: 탭·리스트·상세 패널(로드뷰/스트리트뷰 링크), 승인하면 목록에서 빠지고 다음 장소가 선택된다', async () => {
    loginAs(ADMIN);
    mockAdminApi();
    axios.put.mockResolvedValueOnce({ data: { message: '장소를 승인했습니다.', venue: { ...PENDING[0], status: 'approved' } } });
    renderApp('/admin/venues?status=pending');

    expect(await screen.findByRole('tab', { name: /승인 대기\s*2/ })).toHaveAttribute('aria-selected', 'true');
    const panel = await screen.findByLabelText('장소 상세 검수');
    expect(within(panel).getByRole('heading', { name: /코드아이티 체육관/ })).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /카카오 로드뷰 보기/ })).toHaveAttribute('href', 'https://map.kakao.com/link/roadview/37.54,127.05');
    expect(within(panel).getByRole('link', { name: /구글 스트리트뷰 보기/ })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=37.54,127.05'
    );
    expect(within(panel).getByRole('link', { name: /카카오 로드뷰 보기/ })).toHaveAttribute('target', '_blank');
    expect(within(panel).getByText('코드아이티 동호회')).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/admin/venues/7', { status: 'approved' }, AUTH));
    expect(await screen.findByRole('status')).toHaveTextContent('장소를 승인했습니다.');
    const list = screen.getByRole('list', { name: '장소 목록' });
    await waitFor(() => expect(within(list).queryByText('코드아이티 체육관')).not.toBeInTheDocument());
    expect(await screen.findByRole('heading', { name: /한강 뚝섬 농구장/ })).toBeInTheDocument();
  });

  test('장소 수정: 수정 폼에서 저장하면 PUT으로 정보를 보낸다', async () => {
    loginAs(ADMIN);
    mockAdminApi();
    axios.put.mockResolvedValueOnce({ data: { message: '장소 정보를 저장했습니다.', venue: { ...PENDING[0], name: '코드아이티 실내 체육관' } } });
    renderApp('/admin/venues?status=pending&id=7');
    const panel = await screen.findByLabelText('장소 상세 검수');
    fireEvent.click(await within(panel).findByRole('button', { name: '수정' }));
    const form = screen.getByRole('form', { name: '장소 정보 수정' });
    fireEvent.change(within(form).getByDisplayValue('코드아이티 체육관'), { target: { value: '코드아이티 실내 체육관' } });
    fireEvent.click(within(form).getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        'http://localhost:5001/api/admin/venues/7',
        expect.objectContaining({ name: '코드아이티 실내 체육관', sport: '농구', lat: 37.54, lng: 127.05 }),
        AUTH
      )
    );
    expect(await within(panel).findByRole('heading', { name: /코드아이티 실내 체육관/ })).toBeInTheDocument();
  });

  test('장소 수정: 종목을 여러 개 고르고 대표 종목을 정해 저장한다', async () => {
    loginAs(ADMIN);
    mockAdminApi();
    const base = axios.get.getMockImplementation();
    // 이름으로 종목을 추측해 가져온 체육관. '스쿼시'는 지금 비활성화된 종목
    const gym = { ...detailOf(PENDING[0]), sport: '배드민턴', sports: ['배드민턴', '농구', '스쿼시'] };
    axios.get.mockImplementation((url, ...rest) =>
      url.endsWith('/api/admin/venues/7') ? Promise.resolve({ data: { venue: gym } }) : base(url, ...rest)
    );
    axios.put.mockResolvedValueOnce({
      data: { message: '장소 정보를 저장했습니다.', venue: { ...PENDING[0], sport: '탁구', sports: ['탁구', '농구'] } },
    });
    renderApp('/admin/venues?status=pending&id=7');
    const panel = await screen.findByLabelText('장소 상세 검수');
    expect(within(panel).getByText('배드민턴 · 농구 · 스쿼시')).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: '수정' }));

    const form = screen.getByRole('form', { name: '장소 정보 수정' });
    const group = within(form).getByRole('group', { name: '이 장소에서 하는 종목' });
    const chip = (name) => within(group).getByRole('button', { name });
    const main = within(form).getByLabelText(/대표 종목/);
    const save = within(form).getByRole('button', { name: '저장' });
    expect(chip('농구')).toHaveAttribute('aria-pressed', 'true');
    expect(chip('탁구')).toHaveAttribute('aria-pressed', 'false');
    expect(chip('스쿼시 (비활성)')).toHaveAttribute('aria-pressed', 'true');

    // 모두 끄면 저장할 수 없다
    fireEvent.click(chip('스쿼시 (비활성)'));
    fireEvent.click(chip('배드민턴'));
    expect(main).toHaveValue('농구'); // 대표 종목을 끄면 남은 종목이 대표가 된다
    fireEvent.click(chip('농구'));
    expect(within(form).getByText('종목을 하나 이상 골라 주세요.')).toBeInTheDocument();
    expect(save).toBeDisabled();

    fireEvent.click(chip('농구'));
    fireEvent.click(chip('탁구'));
    fireEvent.change(main, { target: { value: '탁구' } });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        'http://localhost:5001/api/admin/venues/7',
        expect.objectContaining({ sport: '탁구', sports: ['농구', '탁구'] }),
        AUTH
      )
    );
    expect(await within(panel).findByText('탁구 · 농구')).toBeInTheDocument();
  });

  test('장소가 500곳을 넘으면 일부만 보인다고 알려 주고, 검색은 서버에서 전체를 찾는다', async () => {
    loginAs(ADMIN);
    mockAdminApi();
    const base = axios.get.getMockImplementation();
    const approved = PENDING.map((v) => ({ ...v, status: 'approved' }));
    const far = { ...approved[0], id: 1400, name: '가덕생활체육공원', address: '부산 강서구' };
    axios.get.mockImplementation((url, ...rest) => {
      const counts = { ...COUNTS, approved: 1499 };
      if (url.includes('/api/admin/venues?status=approved&q=')) return Promise.resolve({ data: { venues: [far], counts } });
      if (url.includes('/api/admin/venues?status=approved')) return Promise.resolve({ data: { venues: approved, counts } });
      if (url.endsWith('/api/admin/venues/1400')) return Promise.resolve({ data: { venue: { ...detailOf(far), clubs: [] } } });
      return base(url, ...rest);
    });
    renderApp('/admin/venues?status=approved');
    const list = await screen.findByRole('list', { name: '장소 목록' });
    expect(await within(list).findByText(/최근 등록한 2곳만 보여요/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('장소 검색'), { target: { value: '가덕' } });
    expect(await within(list).findByText('가덕생활체육공원')).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledWith(`http://localhost:5001/api/admin/venues?status=approved&q=${encodeURIComponent('가덕')}`, AUTH);
    expect(within(list).queryByText(/만 보여요/)).not.toBeInTheDocument();
  });

  test('동호회가 있는 장소 삭제는 한 번 더 확인한 뒤 force로 삭제한다', async () => {
    loginAs(ADMIN);
    mockAdminApi();
    axios.delete
      .mockRejectedValueOnce({ response: { status: 409, data: { error: '이 장소에 동호회 1개가 있어요.', club_count: 1 } } })
      .mockResolvedValueOnce({ data: { message: "'코드아이티 체육관' 장소를 삭제했습니다." } });
    renderApp('/admin/venues?status=pending&id=7');
    const panel = await screen.findByLabelText('장소 상세 검수');
    fireEvent.click(await within(panel).findByRole('button', { name: '삭제' }));
    await waitFor(() => expect(axios.delete).toHaveBeenCalledTimes(2));
    expect(axios.delete).toHaveBeenNthCalledWith(1, 'http://localhost:5001/api/admin/venues/7', AUTH);
    expect(axios.delete).toHaveBeenNthCalledWith(2, 'http://localhost:5001/api/admin/venues/7?force=true', AUTH);
    expect(window.confirm).toHaveBeenCalledTimes(2);
  });

  test('동호회 관리: 표 검색·장소 상태 필터·삭제', async () => {
    loginAs(ADMIN);
    mockAdminApi();
    axios.delete.mockResolvedValueOnce({ data: { message: "'잠실 셔틀콕즈' 동호회를 삭제했습니다." } });
    renderApp('/admin/clubs');
    const table = await screen.findByRole('table', { name: '동호회 목록' });
    expect(await within(table).findByText('잠실 셔틀콕즈')).toBeInTheDocument();
    expect(within(table).getByText('승인 대기')).toBeInTheDocument(); // 소속 장소 상태

    fireEvent.change(screen.getByLabelText('동호회 검색'), { target: { value: '코드' } });
    expect(within(table).queryByText('잠실 셔틀콕즈')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('동호회 검색'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('장소 상태 필터'), { target: { value: 'approved' } });
    expect(within(table).queryByText('코드아이티 동호회')).not.toBeInTheDocument();

    fireEvent.click(within(table).getByRole('button', { name: '잠실 셔틀콕즈 삭제' }));
    await waitFor(() => expect(axios.delete).toHaveBeenCalledWith('http://localhost:5001/api/admin/clubs/1', AUTH));
    await waitFor(() => expect(within(table).queryByText('잠실 셔틀콕즈')).not.toBeInTheDocument());
  });

  test('회원 관리: 검색과 관리자 권한 토글 (본인 해제 불가)', async () => {
    loginAs(ADMIN);
    mockAdminApi();
    axios.put.mockResolvedValueOnce({ data: { message: '유나님에게 관리자 권한을 부여했습니다.', user: { id: 6, is_admin: true } } });
    renderApp('/admin/users');
    const table = await screen.findByRole('table', { name: '회원 목록' });
    expect(await within(table).findByText('yuna@test.com')).toBeInTheDocument();
    expect(within(table).getByRole('switch', { name: '관리자 최고 관리자 권한' })).toBeDisabled();

    const yunaSwitch = within(table).getByRole('switch', { name: '유나 최고 관리자 권한' });
    expect(yunaSwitch).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(yunaSwitch);
    await waitFor(() => expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/admin/users/6/admin', { is_admin: true }, AUTH));
    await waitFor(() => expect(yunaSwitch).toHaveAttribute('aria-checked', 'true'));

    fireEvent.change(screen.getByLabelText('회원 검색'), { target: { value: 'admin@' } });
    expect(within(table).queryByText('yuna@test.com')).not.toBeInTheDocument();
  });
});

describe('동호회 운영 CRUD (일정 수정·삭제 / 회원 역할·내보내기 / 정보 수정 / 탈퇴)', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const SCHEDULE = {
    id: 1, club_id: 1, title: '토요 정기 운동', description: '복식 위주', start_at: '2099-11-21 09:00:00', end_at: '2099-11-21 12:00:00',
    venue: { id: 1, name: '잠실 배드민턴 체육관', address: '서울 송파구' }, capacity: 20, fee: 5000, rsvp_deadline: '2099-11-20 22:00:00',
    counts: { attend: 2, maybe: 0, absent: 0 }, my_response: null, is_closed: false, close_reason: null, can_vote: true, can_attend: true,
    created_by: { id: 1, nickname: '민수' },
  };
  // role: 'admin'(회장) | 'vice'(부회장: 전체 권한) | 'treasurer'(총무: 일정만) | 'member'
  const ROLES = [
    { id: 11, name: '부회장', can_manage_schedules: true, can_manage_members: true, can_manage_club: true, sort_order: 10, member_count: 1 },
    { id: 12, name: '총무', can_manage_schedules: true, can_manage_members: false, can_manage_club: false, sort_order: 20, member_count: 0 },
  ];
  const ALL = { manage_schedules: true, manage_members: true, manage_club: true };
  const PERMS = {
    admin: ALL,
    vice: ALL,
    treasurer: { manage_schedules: true, manage_members: false, manage_club: false },
    member: { manage_schedules: false, manage_members: false, manage_club: false },
  };
  const CUSTOM = { vice: { id: 11, name: '부회장' }, treasurer: { id: 12, name: '총무' } };
  const myFields = (role) => ({
    my_role: role === 'admin' ? 'admin' : 'member',
    my_role_label: { admin: '회장', vice: '부회장', treasurer: '총무', member: '회원' }[role],
    my_custom_role: CUSTOM[role] || null,
    is_president: role === 'admin',
    permissions: PERMS[role],
    can_access_manage: role !== 'member',
  });
  const clubSchedules = (role) => ({
    club: { id: 1, name: '잠실 셔틀콕즈', venue_id: 1, venue_name: '잠실 배드민턴 체육관', venue_status: 'approved', sport: '배드민턴', member_count: 4, max_members: 30 },
    ...myFields(role),
    can_manage: PERMS[role].manage_schedules,
    schedules: [SCHEDULE],
  });
  const YUNA = { user_id: 6, nickname: '유나', role: 'member', custom_role_id: null, custom_role_name: null, role_label: '회원', status: 'approved', joined_at: '2026-10-01 10:00:00' };
  const membersOf = (role) => ({
    club: { id: 1, name: '잠실 셔틀콕즈', description: '초보~중수 환영', venue_id: 1, venue_name: '잠실 배드민턴 체육관', sport: '배드민턴', max_members: 30, member_count: 4 },
    ...myFields(role),
    pending: [],
    members: [
      { user_id: 1, nickname: '민수', role: 'admin', custom_role_id: null, custom_role_name: null, role_label: '회장', status: 'approved', joined_at: '2026-09-01 10:00:00' },
      { user_id: 3, nickname: '현우', role: 'member', custom_role_id: 11, custom_role_name: '부회장', role_label: '부회장', status: 'approved', joined_at: '2026-09-05 10:00:00' },
      YUNA,
    ],
  });

  function setup({ me = ME, role = 'admin' } = {}) {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(me));
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: me } });
      if (url.includes('/api/clubs/1/schedules')) return Promise.resolve({ data: clubSchedules(role) });
      if (url.endsWith('/api/schedules/1')) return Promise.resolve({ data: { schedule: { ...SCHEDULE, attendees: { attend: [], maybe: [], absent: [] } } } });
      if (url.endsWith('/api/clubs/1/members')) return Promise.resolve({ data: membersOf(role) });
      if (url.endsWith('/api/clubs/1/roles')) return Promise.resolve({ data: { roles: ROLES } });
      if (url.endsWith('/api/venues')) return Promise.resolve({ data: VENUES });
      if (url.endsWith('/api/me/clubs')) return Promise.resolve({ data: { clubs: [] } });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
  }

  async function openSheet() {
    renderApp('/clubs/1');
    fireEvent.click(await screen.findByRole('button', { name: /토요 정기 운동/ }));
    return screen.findByRole('dialog');
  }

  test('일반 회원의 일정 바텀시트에는 수정·삭제 버튼이 없다', async () => {
    setup({ role: 'member' });
    const sheet = await openSheet();
    await within(sheet).findByText('참석 여부를 알려주세요');
    expect(within(sheet).queryByRole('button', { name: '수정' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: '삭제' })).not.toBeInTheDocument();
  });

  test('회장/일정 관리 운영진: 수정을 누르면 기존 값이 채워진 폼으로 이동하고, 저장하면 PUT 후 돌아온다', async () => {
    setup({ role: 'treasurer' });
    axios.put.mockResolvedValueOnce({ data: { message: '일정을 수정했습니다.', schedule: SCHEDULE } });
    const sheet = await openSheet();
    fireEvent.click(await within(sheet).findByRole('button', { name: '수정' }));

    expect(await screen.findByRole('heading', { name: '일정 수정하기' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('일정 제목 *')).toHaveValue('토요 정기 운동'));
    expect(screen.getByLabelText('모임 날짜 *')).toHaveValue('2099-11-21');
    expect(screen.getByLabelText('시작 시간 *')).toHaveValue('09:00');
    expect(screen.getByLabelText('종료 시간')).toHaveValue('12:00');
    expect(screen.getByLabelText('정원 (명)')).toHaveValue(20);
    expect(screen.getByLabelText('참가비 (원)')).toHaveValue(5000);
    expect(screen.getByLabelText('투표 마감 (선택)')).toHaveValue('2099-11-20T22:00');
    expect(screen.getByLabelText('설명 (선택)')).toHaveValue('복식 위주');

    fireEvent.change(screen.getByLabelText('일정 제목 *'), { target: { value: '토요 정기 운동 (시간 변경)' } });
    fireEvent.change(screen.getByLabelText('시작 시간 *'), { target: { value: '10:00' } });
    fireEvent.click(screen.getByRole('button', { name: '수정 완료' }));

    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        'http://localhost:5001/api/schedules/1',
        {
          title: '토요 정기 운동 (시간 변경)', start_at: '2099-11-21T10:00', end_at: '2099-11-21T12:00', venue_id: 1,
          capacity: 20, fee: 5000, rsvp_deadline: '2099-11-20T22:00', description: '복식 위주',
        },
        AUTH
      )
    );
    expect(await screen.findByText('일정을 수정했어요 ✏️')).toBeInTheDocument();
    // 장소 목록 전체를 받지 않고, 일정의 기존 장소를 그대로 보여 줬다
    expect(axios.get.mock.calls.some(([u]) => u.endsWith('/api/venues'))).toBe(false);
  });

  test('회장/일정 관리 운영진: 삭제는 확인창 후 DELETE하고 목록에서 사라진다 (취소하면 아무 일도 없다)', async () => {
    setup({ role: 'admin' });
    axios.delete.mockResolvedValueOnce({ data: { message: "'토요 정기 운동' 일정을 삭제했습니다." } });
    const sheet = await openSheet();

    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(await within(sheet).findByRole('button', { name: '삭제' }));
    expect(axios.delete).not.toHaveBeenCalled();

    fireEvent.click(within(sheet).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(axios.delete).toHaveBeenCalledWith('http://localhost:5001/api/schedules/1', AUTH));
    expect(await screen.findByText('예정된 일정이 없어요.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('일정을 삭제했습니다');
  });

  test('회장: 회원 옆 직책 드롭다운으로 바로 직책을 부여하고, 내보내기도 할 수 있다', async () => {
    setup({ me: { ...ME, id: 1, nickname: '민수' }, role: 'admin' });
    axios.put.mockResolvedValueOnce({
      data: { message: '유나님을 총무(으)로 지정했습니다.', member: { ...YUNA, custom_role_id: 12, custom_role_name: '총무', role_label: '총무' } },
    });
    axios.delete.mockResolvedValueOnce({ data: { message: '현우님을 동호회에서 내보냈습니다.' } });
    renderApp('/clubs/1/manage');

    await screen.findByText('기존 회원 목록');
    // 회장 본인 행에는 드롭다운·내보내기 없음
    expect(screen.queryByRole('combobox', { name: '민수 직책' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '민수 내보내기' })).not.toBeInTheDocument();
    expect(await screen.findByRole('combobox', { name: '현우 직책' })).toHaveValue('11');
    const yuna = screen.getByRole('combobox', { name: '유나 직책' });
    expect(yuna).toHaveValue('');
    expect(within(yuna).getAllByRole('option').map((o) => o.textContent)).toEqual(['일반 회원', '부회장', '총무']);

    fireEvent.change(yuna, { target: { value: '12' } });
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/members/6/role', { custom_role_id: 12 }, AUTH)
    );
    await waitFor(() => expect(screen.getByRole('combobox', { name: '유나 직책' })).toHaveValue('12'));
    expect(screen.getByRole('status')).toHaveTextContent('유나님을 총무(으)로 지정했습니다.');

    fireEvent.click(screen.getByRole('button', { name: '현우 내보내기' }));
    await waitFor(() => expect(axios.delete).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/members/3', AUTH));
    await waitFor(() => expect(screen.queryByRole('combobox', { name: '현우 직책' })).not.toBeInTheDocument());
  });

  test('부회장(회원 관리 권한): 직책 없는 회원만 내보낼 수 있고, 직책 드롭다운·직책 설정·위험 구역은 없다', async () => {
    setup({ me: { ...ME, id: 3, nickname: '현우' }, role: 'vice' });
    renderApp('/clubs/1/manage');
    await screen.findByText('기존 회원 목록');
    expect(screen.getByText('신규 가입 대기')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '유나 내보내기' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '민수 내보내기' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText('운영진 직책 설정')).not.toBeInTheDocument();
    expect(screen.queryByText('⚠️ 위험 구역')).not.toBeInTheDocument();
    expect(axios.get).not.toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/roles', expect.anything());
  });

  test('총무(일정 관리만): 관리 화면에 회원 목록만 보이고 가입 대기·정보 수정·내보내기는 없다', async () => {
    setup({ me: { ...ME, id: 4, nickname: '서연' }, role: 'treasurer' });
    renderApp('/clubs/1/manage');
    await screen.findByText('기존 회원 목록');
    expect(screen.getAllByText('총무').length).toBeGreaterThan(0); // 내 직책 뱃지
    expect(screen.queryByText('신규 가입 대기')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /동호회 정보 수정/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /내보내기/ })).not.toBeInTheDocument();
  });

  test('회원 목록에는 회장·직책 뱃지가 보인다', async () => {
    setup({ me: { ...ME, id: 1 }, role: 'admin' });
    renderApp('/clubs/1/manage');
    const list = await screen.findByRole('region', { name: /기존 회원 목록/ });
    expect(within(list).getByText('회장')).toBeInTheDocument();
    expect(within(list).getByText('부회장', { selector: 'span' })).toBeInTheDocument();
  });

  test('회장: 운영진 직책을 추가·수정·삭제한다', async () => {
    setup({ me: { ...ME, id: 1 }, role: 'admin' });
    axios.post.mockResolvedValueOnce({ data: { message: "'경기이사' 직책을 추가했습니다.", role: { id: 13, name: '경기이사' } } });
    axios.put.mockResolvedValueOnce({ data: { message: "'부회장단' 직책을 수정했습니다.", role: { ...ROLES[0], name: '부회장단' } } });
    axios.delete.mockResolvedValueOnce({ data: { message: "'총무' 직책을 삭제했습니다.", demoted: 0 } });
    renderApp('/clubs/1/manage');

    const section = await screen.findByRole('region', { name: /운영진 직책 설정/ });
    expect(within(section).getByText('부회장')).toBeInTheDocument();
    expect(within(section).getByText('총무')).toBeInTheDocument();

    // 추가
    fireEvent.click(within(section).getByRole('button', { name: '새 직책 추가' }));
    const addForm = within(section).getByRole('form', { name: '직책 추가' });
    fireEvent.change(within(addForm).getByLabelText('직책명'), { target: { value: '  경기이사 ' } });
    fireEvent.click(within(addForm).getByLabelText('일정 관리'));
    fireEvent.click(within(addForm).getByRole('button', { name: '직책 추가' }));
    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        'http://localhost:5001/api/clubs/1/roles',
        { name: '경기이사', can_manage_schedules: true, can_manage_members: false, can_manage_club: false },
        AUTH
      )
    );
    expect(await screen.findByRole('status')).toHaveTextContent("'경기이사' 직책을 추가했습니다.");

    // 수정: 이름 변경 + 정보 수정 권한 끄기
    fireEvent.click(within(section).getByRole('button', { name: '부회장 직책 수정' }));
    const editForm = within(section).getByRole('form', { name: '저장' });
    expect(within(editForm).getByLabelText('동호회 정보 수정')).toBeChecked();
    fireEvent.change(within(editForm).getByLabelText('직책명'), { target: { value: '부회장단' } });
    fireEvent.click(within(editForm).getByLabelText('동호회 정보 수정'));
    fireEvent.click(within(editForm).getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        'http://localhost:5001/api/clubs/1/roles/11',
        { name: '부회장단', can_manage_schedules: true, can_manage_members: true, can_manage_club: false },
        AUTH
      )
    );

    // 삭제 (확인창)
    await waitFor(() => expect(within(section).queryByRole('form', { name: '저장' })).not.toBeInTheDocument());
    fireEvent.click(within(section).getByRole('button', { name: '총무 직책 수정' }));
    fireEvent.click(within(section).getByRole('button', { name: '삭제' }));
    expect(window.confirm).toHaveBeenCalledWith("'총무' 직책을 삭제할까요?");
    await waitFor(() => expect(axios.delete).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/roles/12', AUTH));
  });

  test('회장 위임: 회원을 고르고 확인창에서 위임하면 동호회 화면으로 이동한다', async () => {
    setup({ me: { ...ME, id: 1, nickname: '민수' }, role: 'admin' });
    axios.put.mockResolvedValueOnce({
      data: { message: '현우님에게 회장을 위임했습니다. 이제 일반 회원이에요.', new_president: { user_id: 3, nickname: '현우' } },
    });
    renderApp('/clubs/1/manage');

    const transferBtn = await screen.findByRole('button', { name: '회장 위임' });
    expect(transferBtn).toBeDisabled();
    const select = screen.getByRole('combobox', { name: '새 회장 선택' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['새 회장 선택', '현우 (부회장)', '유나']);
    fireEvent.change(select, { target: { value: '3' } });
    fireEvent.click(transferBtn);

    const dialog = screen.getByRole('dialog', { name: '회장을 위임할까요?' });
    expect(dialog).toHaveTextContent('현우님이 잠실 셔틀콕즈의 새 회장이 돼요.');
    fireEvent.click(within(dialog).getByRole('button', { name: '위임하기' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/transfer', { user_id: 3 }, AUTH)
    );
    expect(await screen.findByText('현우님에게 회장을 위임했습니다. 이제 일반 회원이에요.')).toBeInTheDocument();
    expect(await screen.findByText('다가오는 일정')).toBeInTheDocument();
  });

  test('동호회 폐쇄: 이름을 정확히 입력해야 삭제 버튼이 켜지고, 폐쇄 후 내 모임으로 이동한다', async () => {
    setup({ me: { ...ME, id: 1, nickname: '민수' }, role: 'admin' });
    axios.delete.mockResolvedValueOnce({ data: { message: "'잠실 셔틀콕즈' 동호회를 폐쇄했습니다." } });
    renderApp('/clubs/1/manage');

    fireEvent.click(await screen.findByRole('button', { name: '폐쇄하기' }));
    const dialog = screen.getByRole('dialog', { name: '동호회를 폐쇄할까요?' });
    const confirmBtn = within(dialog).getByRole('button', { name: '영구 삭제' });
    const input = within(dialog).getByLabelText('폐쇄할 동호회 이름 입력');
    expect(confirmBtn).toBeDisabled();
    fireEvent.change(input, { target: { value: '잠실' } });
    expect(confirmBtn).toBeDisabled();
    fireEvent.change(input, { target: { value: '잠실 셔틀콕즈' } });
    expect(confirmBtn).toBeEnabled();

    fireEvent.click(confirmBtn);
    await waitFor(() => expect(axios.delete).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1', AUTH));
    expect(await screen.findByText('아직 가입한 동호회가 없어요.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent("'잠실 셔틀콕즈' 동호회를 폐쇄했습니다.");
  });

  test('폐쇄 확인창은 취소하면 아무것도 지우지 않는다', async () => {
    setup({ me: { ...ME, id: 1 }, role: 'admin' });
    renderApp('/clubs/1/manage');
    fireEvent.click(await screen.findByRole('button', { name: '폐쇄하기' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(axios.delete).not.toHaveBeenCalled();
  });

  test('동호회 이름/소개 수정 폼', async () => {
    setup({ me: { ...ME, id: 1 }, role: 'admin' });
    axios.put.mockResolvedValueOnce({
      data: { message: '동호회 정보를 수정했습니다.', club: { id: 1, name: '잠실 셔틀콕즈 2기', description: '토요일 오전 복식' } },
    });
    renderApp('/clubs/1/manage');
    fireEvent.click(await screen.findByRole('button', { name: /동호회 정보 수정/ }));
    const form = screen.getByRole('form', { name: '동호회 정보 수정' });
    expect(within(form).getByLabelText('동호회 이름')).toHaveValue('잠실 셔틀콕즈');
    expect(within(form).getByLabelText('한 줄 소개')).toHaveValue('초보~중수 환영');
    fireEvent.change(within(form).getByLabelText('동호회 이름'), { target: { value: '잠실 셔틀콕즈 2기' } });
    fireEvent.change(within(form).getByLabelText('한 줄 소개'), { target: { value: '토요일 오전 복식' } });
    fireEvent.click(within(form).getByRole('button', { name: '저장하기' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        'http://localhost:5001/api/clubs/1',
        { name: '잠실 셔틀콕즈 2기', description: '토요일 오전 복식' },
        AUTH
      )
    );
    expect(await screen.findByText('잠실 셔틀콕즈 2기')).toBeInTheDocument();
  });

  test('일반 회원은 동호회 상세에서 확인 후 탈퇴하고 내 모임으로 이동한다', async () => {
    setup({ role: 'member' });
    axios.delete.mockResolvedValueOnce({ data: { message: "'잠실 셔틀콕즈'에서 탈퇴했습니다." } });
    renderApp('/clubs/1');
    fireEvent.click(await screen.findByRole('button', { name: '동호회 탈퇴' }));
    await waitFor(() => expect(axios.delete).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/leave', AUTH));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("'잠실 셔틀콕즈' 동호회에서 탈퇴할까요?"));
    expect(window.alert).toHaveBeenCalledWith("'잠실 셔틀콕즈'에서 탈퇴했습니다.");
    expect(await screen.findByText('아직 가입한 동호회가 없어요.')).toBeInTheDocument();
  });

  test('회장에게는 탈퇴 버튼 대신 위임 안내가 보인다', async () => {
    setup({ role: 'admin' });
    renderApp('/clubs/1');
    expect(await screen.findByText('회장은 동호회를 탈퇴할 수 없어요. 관리 화면에서 회장을 위임하면 탈퇴할 수 있어요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '동호회 탈퇴' })).not.toBeInTheDocument();
  });
});

describe('탐색: 풀스크린 지도 + 플로팅 검색·종목 칩 + 바텀시트', () => {
  const EXPLORE_VENUES = [
    {
      id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴', address: '서울 송파구 올림픽로 25', lat: 37.5154, lng: 127.073, club_count: 2,
      clubs: [
        { id: 1, name: '잠실 셔틀콕즈', recruit_status: 'recruiting', recruit_status_label: '모집중', member_count: 4, max_members: 30, my_status: 'approved' },
        { id: 5, name: '잠실 새벽콕', recruit_status: 'recruiting', recruit_status_label: '모집중', member_count: 2, max_members: 20, my_status: null },
      ],
    },
    { id: 2, name: '성수 루프탑 풋살장', sport: '풋살', address: '서울 성동구', lat: 37.5445, lng: 127.0557, club_count: 0, clubs: [] },
  ];
  const mapState = {};

  function installFakeKakaoMap() {
    Object.assign(mapState, { map: null, overlays: [], listeners: {}, bounds: null });
    class LatLng {
      constructor(lat, lng) { this.lat = lat; this.lng = lng; }
      getLat() { return this.lat; }
      getLng() { return this.lng; }
    }
    window.kakao = {
      maps: {
        load: (cb) => cb(),
        LatLng,
        LatLngBounds: class { constructor() { this.points = []; } extend(p) { this.points.push(p); } },
        Map: class {
          constructor(el, opts) { this.el = el; this.center = opts.center; this.level = opts.level; mapState.map = this; }
          setCenter(c) { this.center = c; }
          getCenter() { return this.center; }
          setLevel(l) { this.level = l; }
          panTo(c) { this.center = c; }
          setBounds(b) { mapState.bounds = b; }
        },
        // 오버레이 DOM을 지도 컨테이너에 붙여서 테스트에서 클릭할 수 있게
        CustomOverlay: class {
          constructor({ position, content, map }) {
            this.position = position; this.content = content; this.map = null;
            mapState.overlays.push(this);
            if (map) this.setMap(map);
          }
          setMap(map) {
            if (this.map) this.content.remove();
            this.map = map;
            if (map) map.el.appendChild(this.content);
          }
          setPosition(p) { this.position = p; }
          setZIndex() {}
        },
        event: { addListener: (t, type, h) => { mapState.listeners[type] = h; } },
      },
    };
  }

  beforeEach(() => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.includes('/api/venues')) {
        const qs = new URLSearchParams(url.split('?')[1] || '');
        const sport = qs.get('sport');
        const q = qs.get('q');
        return Promise.resolve({
          data: EXPLORE_VENUES.filter(
            (v) => (!sport || v.sport === sport) && (!q || `${v.name} ${v.address} ${v.clubs.map((c) => c.name).join(' ')}`.includes(q))
          ),
        });
      }
      return Promise.resolve({ data: [] });
    });
  });

  afterEach(() => {
    delete window.kakao;
  });

  test('하단 검색 탭과 메인 상단 돋보기로 탐색 화면에 들어간다', async () => {
    renderApp();
    expect(screen.getByRole('link', { name: '장소·동호회 검색' })).toHaveAttribute('href', '/explore');
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    expect(await screen.findByLabelText('장소명·지역·동호회명 검색')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '종목 필터' })).toBeInTheDocument();
    // 기본은 지도 + 접힌 바텀시트: 핸들을 누르면 목록이 펼쳐진다
    const handle = await screen.findByRole('button', { name: '주변 구장 2곳 보기' });
    expect(handle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: '검색 결과' })).not.toBeInTheDocument();
    fireEvent.click(handle);
    expect(await screen.findByText('잠실 배드민턴 체육관')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '목록 접기' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: '목록 접기' }));
    await waitFor(() => expect(screen.queryByRole('list', { name: '검색 결과' })).not.toBeInTheDocument());
  });

  test('바텀시트 핸들을 위로 끌면 펼쳐지고, 아래로 끌면 접힌다', async () => {
    // jsdom 에는 PointerEvent 가 없어 clientY 가 빠지므로 MouseEvent 기반으로 흉내 낸다
    const OriginalPointerEvent = window.PointerEvent;
    window.PointerEvent = class extends MouseEvent {
      constructor(type, init = {}) {
        super(type, init);
        this.pointerId = init.pointerId;
      }
    };
    renderApp('/explore');
    const handle = await screen.findByRole('button', { name: '주변 구장 2곳 보기' });
    fireEvent.pointerDown(handle, { clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 450, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientY: 450, pointerId: 1 });
    expect(await screen.findByRole('list', { name: '검색 결과' })).toBeInTheDocument();

    const collapse = screen.getByRole('button', { name: '목록 접기' });
    fireEvent.pointerDown(collapse, { clientY: 200, pointerId: 1 });
    fireEvent.pointerMove(collapse, { clientY: 400, pointerId: 1 });
    fireEvent.pointerUp(collapse, { clientY: 400, pointerId: 1 });
    await waitFor(() => expect(screen.queryByRole('list', { name: '검색 결과' })).not.toBeInTheDocument());
    window.PointerEvent = OriginalPointerEvent;
  });

  test('종목 칩과 검색어로 실시간 필터링된다 (서버에 sport/q 전달)', async () => {
    renderApp('/explore?view=list');
    const results = await screen.findByRole('list', { name: '검색 결과' });
    expect(within(results).getAllByRole('listitem')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /풋살/, pressed: false }));
    await waitFor(() => expect(axios.get).toHaveBeenCalledWith(expect.stringContaining(`sport=${encodeURIComponent('풋살')}`), expect.anything()));
    await waitFor(() => expect(screen.queryByText('잠실 배드민턴 체육관')).not.toBeInTheDocument());
    expect(screen.getByText('성수 루프탑 풋살장')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '전체' }));
    fireEvent.change(screen.getByLabelText('장소명·지역·동호회명 검색'), { target: { value: '새벽콕' } });
    await waitFor(() => expect(axios.get).toHaveBeenCalledWith(expect.stringContaining(`q=${encodeURIComponent('새벽콕')}`), expect.anything()));
    await waitFor(() => expect(screen.queryByText('성수 루프탑 풋살장')).not.toBeInTheDocument());
    expect(screen.getByText('잠실 배드민턴 체육관')).toBeInTheDocument();
    expect(screen.getByText("'새벽콕' 검색 결과 1곳")).toBeInTheDocument();
  });

  describe('동호회 조건 (실력·활동 요일·월 회비)', () => {
    const lastVenueQuery = () => {
      const urls = axios.get.mock.calls.map(([u]) => u).filter((u) => u.includes('/api/venues'));
      return new URLSearchParams(urls[urls.length - 1].split('?')[1] || '');
    };

    test('조건을 골라 적용하면 서버에 보내고, 제목·요약이 조건 결과로 바뀐다', async () => {
      renderApp('/explore');
      await screen.findByRole('button', { name: '주변 구장 2곳 보기' });
      expect(lastVenueQuery().has('skill')).toBe(false);

      fireEvent.click(screen.getByRole('button', { name: '동호회 조건' }));
      const sheet = await screen.findByRole('dialog', { name: '동호회 조건' });
      expect(within(sheet).getByRole('button', { name: '초기화' })).toBeDisabled();
      fireEvent.click(within(sheet).getByRole('button', { name: '초보' }));
      fireEvent.click(within(sheet).getByRole('button', { name: '목요일' }));
      fireEvent.click(within(sheet).getByRole('button', { name: '화요일' }));
      fireEvent.click(within(sheet).getByRole('button', { name: '3만원 이하' }));
      // 적용하기 전에는 검색하지 않는다
      expect(lastVenueQuery().has('skill')).toBe(false);
      fireEvent.click(within(sheet).getByRole('button', { name: '적용하기' }));

      await waitFor(() => expect(lastVenueQuery().get('skill')).toBe('beginner'));
      expect(lastVenueQuery().get('days')).toBe('2,4');
      expect(lastVenueQuery().get('fee_max')).toBe('30000');
      expect(lastVenueQuery().has('bounds')).toBe(true); // 지도 영역 조건은 그대로
      expect(screen.queryByRole('dialog', { name: '동호회 조건' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: '동호회 조건 3개 적용 중' })).toBeInTheDocument();
      expect(await screen.findByText('조건에 맞는 동호회 2개')).toBeInTheDocument();
      expect(screen.getByText('초보 · 화·목 · 3만원 이하')).toBeInTheDocument();
    });

    test('회비 없음(0원)도 조건으로 보내고, 닫기만 하면 고르던 값은 버린다', async () => {
      renderApp('/explore?fee=0');
      await waitFor(() => expect(lastVenueQuery().get('fee_max')).toBe('0'));
      fireEvent.click(screen.getByRole('button', { name: '동호회 조건 1개 적용 중' }));
      let sheet = await screen.findByRole('dialog', { name: '동호회 조건' });
      expect(within(sheet).getByRole('button', { name: '회비 없음' })).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(within(sheet).getByRole('button', { name: '고수' }));
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog', { name: '동호회 조건' })).not.toBeInTheDocument());
      expect(lastVenueQuery().has('skill')).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: '동호회 조건 1개 적용 중' }));
      sheet = await screen.findByRole('dialog', { name: '동호회 조건' });
      expect(within(sheet).getByRole('button', { name: '고수' })).toHaveAttribute('aria-pressed', 'false');
    });

    test('맞는 동호회가 없으면 안내와 조건 지우기가 보이고, 지우면 전체가 다시 나온다', async () => {
      const base = axios.get.getMockImplementation();
      axios.get.mockImplementation((url, opts) =>
        url.includes('/api/venues') && url.includes('skill=') ? Promise.resolve({ data: [] }) : base(url, opts)
      );
      renderApp('/explore?view=list&skill=advanced');
      expect(await screen.findByText('이 지역에는 조건에 맞는 동호회가 없어요.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '조건 지우기' }));
      expect(await screen.findByText('주변 구장 2곳')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '동호회 조건' })).toBeInTheDocument();
      expect(screen.getByRole('list', { name: '검색 결과' })).toBeInTheDocument();
    });

    test('핀을 눌렀을 때 요약 카드의 동호회마다 실력·활동 시간·회비가 보인다', async () => {
      installFakeKakaoMap();
      const base = axios.get.getMockImplementation();
      axios.get.mockImplementation((url, opts) =>
        url.includes('/api/venues')
          ? Promise.resolve({
              data: [
                {
                  ...EXPLORE_VENUES[0],
                  club_count: 1,
                  clubs: [{ ...EXPLORE_VENUES[0].clubs[1], skill_level: 'C조 이상', activity_time: '평일 06:00~08:00', monthly_fee: 15000 }],
                },
              ],
            })
          : base(url, opts)
      );
      renderApp('/explore?skill=intermediate');
      fireEvent.click(await screen.findByRole('button', { name: '잠실 배드민턴 체육관 지도 핀' }));
      const summary = await screen.findByRole('region', { name: '잠실 배드민턴 체육관 요약' });
      expect(within(summary).getByText('조건에 맞는 동호회 1개')).toBeInTheDocument();
      expect(within(summary).getByText('C조 이상 · 평일 06:00~08:00 · 월 15,000원')).toBeInTheDocument();
    });
  });

  test('목록 카드의 동호회 칩: 내 동호회는 상세로, 아니면 장소 메뉴판(가입/문의)으로 연결된다', async () => {
    renderApp('/explore?view=list');
    expect(await screen.findByRole('link', { name: /잠실 셔틀콕즈/ })).toHaveAttribute('href', '/clubs/1');
    expect(screen.getByRole('link', { name: '잠실 새벽콕' })).toHaveAttribute('href', '/venues/1?club=5');
  });

  test('진입하면 풀스크린 지도에 핀이 뜨고, 핀을 누르면 바텀시트가 장소 요약 카드로 바뀐다', async () => {
    installFakeKakaoMap();
    renderApp('/explore');

    const pin = await screen.findByRole('button', { name: '잠실 배드민턴 체육관 지도 핀' });
    expect(screen.getByRole('button', { name: '성수 루프탑 풋살장 지도 핀' })).toBeInTheDocument();
    // 필터가 없으면 설정한 동네(기본: 잠실) 중심 그대로, 범위는 맞추지 않는다
    expect(mapState.map.center.getLat()).toBe(37.5133);
    expect(mapState.bounds).toBeNull();
    expect(screen.getByRole('button', { name: '주변 구장 2곳 보기' })).toBeInTheDocument();

    fireEvent.click(pin);
    const card = await screen.findByRole('region', { name: '잠실 배드민턴 체육관 요약' });
    expect(card).toHaveTextContent('서울 송파구 올림픽로 25');
    expect(card).toHaveTextContent('배드민턴');
    expect(within(card).getByRole('link', { name: /잠실 셔틀콕즈.*내 동호회/ })).toHaveAttribute('href', '/clubs/1');
    expect(within(card).getByRole('link', { name: /잠실 새벽콕.*가입\/문의/ })).toHaveAttribute('href', '/venues/1?club=5');
    expect(within(card).getByRole('link', { name: '장소 상세 보기' })).toHaveAttribute('href', '/venues/1');
    expect(pin).toHaveAttribute('aria-pressed', 'true');

    // 빈 지도를 누르면 닫히고 다시 접힌 목록 시트
    act(() => mapState.listeners.click());
    expect(screen.queryByRole('region', { name: /요약/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '주변 구장 2곳 보기' })).toBeInTheDocument();

    // 목록 카드의 지도 버튼으로도 요약 카드를 열 수 있다
    fireEvent.click(screen.getByRole('button', { name: '주변 구장 2곳 보기' }));
    fireEvent.click(await screen.findByRole('button', { name: '성수 루프탑 풋살장 지도에서 보기' }));
    expect(await screen.findByRole('region', { name: '성수 루프탑 풋살장 요약' })).toHaveTextContent('아직 이 장소에 동호회가 없어요.');
    fireEvent.click(screen.getByRole('button', { name: '요약 접기' }));
    expect(screen.queryByRole('region', { name: /요약/ })).not.toBeInTheDocument();

    // 필터를 바꾸면 핀도 다시 그려진다
    mapState.map.setCenter(new window.kakao.maps.LatLng(37.5, 127.0)); // 사용자가 지도를 옮겨 둔 상태
    fireEvent.click(within(screen.getByRole('group', { name: '종목 필터' })).getByRole('button', { name: /풋살/ }));
    await waitFor(() => expect(screen.queryByRole('button', { name: '잠실 배드민턴 체육관 지도 핀' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: '성수 루프탑 풋살장 지도 핀' })).toBeInTheDocument();
    // 종목 필터는 지금 보이는 지도 영역 안에서만 거르므로 지도를 옮기지 않는다
    expect(mapState.map.center.getLat()).toBe(37.5);
    expect(mapState.bounds).toBeNull();

    // 검색어는 전국에서 찾으므로 결과가 하나면 그 장소로 옮긴다
    fireEvent.change(screen.getByLabelText('장소명·지역·동호회명 검색'), { target: { value: '성수' } });
    await waitFor(() => expect(mapState.map.center.getLat()).toBe(37.5445));
  });

  test('지도에 보이는 영역(bounds)만 서버에 요청하고, 지도를 옮기면 그 영역으로 다시 불러온다', async () => {
    installFakeKakaoMap();
    renderApp('/explore');
    await screen.findByRole('button', { name: '잠실 배드민턴 체육관 지도 핀' });
    const venueUrls = () => axios.get.mock.calls.map(([u]) => u).filter((u) => u.includes('/api/venues?'));
    // 지도가 영역을 알려 주기 전에는 설정한 동네(잠실) 반경으로 요청한다
    const first = new URLSearchParams(venueUrls()[0].split('?')[1]).get('bounds').split(',').map(Number);
    expect(first).toHaveLength(4);
    expect(first[0]).toBeLessThan(37.5133);
    expect(first[2]).toBeGreaterThan(37.5133);
    expect(first[1]).toBeLessThan(127.1001);
    expect(first[3]).toBeGreaterThan(127.1001);

    // 지도를 옮기고 멈추면(idle) 보이는 영역으로 다시 요청한다
    const { LatLng } = window.kakao.maps;
    mapState.map.getBounds = () => ({
      getSouthWest: () => new LatLng(37.123456, 126.9),
      getNorthEast: () => new LatLng(37.2, 127.0),
    });
    act(() => mapState.listeners.idle());
    await waitFor(() => expect(venueUrls().at(-1)).toContain(`bounds=${encodeURIComponent('37.1235,126.9,37.2,127')}`));
    const calls = venueUrls().length;
    // 같은 영역이면 다시 요청하지 않는다
    act(() => mapState.listeners.idle());
    expect(venueUrls()).toHaveLength(calls);

    // 검색어가 있으면 영역과 상관없이 전국에서 찾는다
    fireEvent.change(screen.getByLabelText('장소명·지역·동호회명 검색'), { target: { value: '잠실' } });
    await waitFor(() => expect(venueUrls().at(-1)).toContain(`q=${encodeURIComponent('잠실')}`));
    expect(venueUrls().at(-1)).not.toContain('bounds=');
  });

  test('한 장소의 여러 종목(sports)을 목록 카드에 모두 보여준다', async () => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.includes('/api/venues')) {
        return Promise.resolve({ data: [{ ...EXPLORE_VENUES[0], sports: ['배드민턴', '탁구'] }] });
      }
      return Promise.resolve({ data: [] });
    });
    renderApp('/explore?view=list');
    const results = await screen.findByRole('list', { name: '검색 결과' });
    const card = within(results).getByRole('listitem');
    expect(within(card).getByText('배드민턴')).toBeInTheDocument();
    expect(within(card).getByText('탁구')).toBeInTheDocument();
  });

  test('서버가 개수 한도에서 잘랐다고 알려 주면 지도를 확대하라는 안내가 보인다', async () => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.includes('/api/venues')) return Promise.resolve({ data: EXPLORE_VENUES, headers: { 'x-venues-truncated': '1' } });
      return Promise.resolve({ data: [] });
    });
    renderApp('/explore');
    expect(await screen.findByText('장소가 많아 일부만 보여요. 지도를 확대해 보세요.')).toBeInTheDocument();
  });

  test('요약 카드의 동호회를 누르면 장소 메뉴판으로 가서 그 동호회가 강조된다', async () => {
    installFakeKakaoMap();
    axios.get.mockImplementation((url) => {
      if (url.includes('/api/venues/1/clubs')) {
        return Promise.resolve({
          data: {
            venue: { id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴', address: '서울 송파구' },
            clubs: [{ id: 5, name: '잠실 새벽콕', is_public: true, recruit_status: 'recruiting', is_new: true, member_count: 2, max_members: 20, owner: { id: 4, nickname: '서연' } }],
          },
        });
      }
      if (url.includes('/api/venues')) return Promise.resolve({ data: EXPLORE_VENUES });
      return Promise.resolve({ data: { user: ME } });
    });
    renderApp('/explore');
    fireEvent.click(await screen.findByRole('button', { name: '잠실 배드민턴 체육관 지도 핀' }));
    fireEvent.click(await screen.findByRole('link', { name: /잠실 새벽콕/ }));
    expect(await screen.findByText('동호회 메뉴판')).toBeInTheDocument();
    expect(document.getElementById('club-5')).toHaveClass('ring-brand-500');
  });

  test('원형 현재 위치 버튼을 누르면 현재 위치로 지도를 이동한다', async () => {
    installFakeKakaoMap();
    const getCurrentPosition = jest.fn((ok) => ok({ coords: { latitude: 37.55, longitude: 127.02 } }));
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true });
    renderApp('/explore');
    fireEvent.click(await screen.findByRole('button', { name: '내 위치로 이동' }));
    expect(getCurrentPosition).toHaveBeenCalled();
    expect(mapState.map.center.getLat()).toBe(37.55);
    expect(mapState.map.level).toBe(5);
    expect(screen.getByLabelText('내 위치')).toBeInTheDocument();
  });

  test('카카오맵을 못 불러오면 안내와 함께 목록 보기로 돌아갈 수 있다', async () => {
    renderApp('/explore');
    expect(await screen.findByText('카카오맵을 불러오지 못했어요')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '목록으로 보기' }));
    expect(await screen.findByRole('list', { name: '검색 결과' })).toBeInTheDocument();
  });
});

describe('마이페이지: 프로필 수정 · 비밀번호 변경 · 다가오는 내 일정', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const NEW_TOKEN = `x.${btoa(JSON.stringify({ userId: 7, exp: 4102444800, v: 2 }))}.y`;
  const mkSchedule = (id, start, extra = {}) => ({
    id, title: `일정 ${id}`, start_at: start, end_at: null, fee: 5000, capacity: 20, attend_count: 3, my_response: 'attend',
    club: { id: 10 + id, name: `동호회 ${id}`, sport: '배드민턴' }, venue: { id: 1, name: '잠실 배드민턴 체육관', address: '서울' }, ...extra,
  });
  let mySchedules;
  let meUser; // 서버의 현재 내 정보 (프로필 저장 후 갱신)

  beforeEach(() => {
    meUser = { ...ME, bio: '주말 배드민턴' };
    mySchedules = [mkSchedule(1, '2099-11-21 09:00:00', { title: '토요 정기 운동', club: { id: 1, name: '잠실 셔틀콕즈', sport: '배드민턴' } }), mkSchedule(2, '2099-11-25 20:00:00')];
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify({ ...ME, bio: '주말 배드민턴' }));
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: meUser } });
      if (url.endsWith('/api/users/me/schedules')) return Promise.resolve({ data: { schedules: mySchedules } });
      if (url.includes('/api/clubs/1/schedules')) {
        return Promise.resolve({
          data: {
            club: { id: 1, name: '잠실 셔틀콕즈', venue_id: 1, venue_name: '잠실 배드민턴 체육관', venue_status: 'approved', sport: '배드민턴', member_count: 4, max_members: 30 },
            my_role: 'member', my_role_label: '회원', can_manage: false, schedules: [],
          },
        });
      }
      return Promise.resolve({ data: CLUBS_RESPONSE });
    });
  });

  test('프로필 수정: 기존 값이 채워진 폼에서 저장하면 즉시 반영되고 완료 알림이 뜬다', async () => {
    axios.put.mockImplementationOnce(() => {
      meUser = { ...ME, nickname: '새닉네임', bio: '평일 풋살도 해요' };
      return Promise.resolve({ data: { message: '프로필을 저장했습니다.', user: meUser, token: NEW_TOKEN } });
    });
    renderApp('/my');
    fireEvent.click(await screen.findByRole('button', { name: '프로필 수정' }));
    const form = screen.getByRole('form', { name: '프로필 수정' });
    expect(within(form).getByLabelText('닉네임')).toHaveValue('테스터');
    expect(within(form).getByLabelText('한 줄 소개')).toHaveValue('주말 배드민턴');

    fireEvent.change(within(form).getByLabelText('닉네임'), { target: { value: '  새닉네임 ' } });
    fireEvent.change(within(form).getByLabelText('한 줄 소개'), { target: { value: '평일 풋살도 해요' } });
    fireEvent.click(within(form).getByRole('button', { name: '저장하기' }));

    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/users/me', { nickname: '새닉네임', bio: '평일 풋살도 해요' }, AUTH)
    );
    expect(await screen.findByText(/새닉네임님/)).toBeInTheDocument();
    expect(screen.getAllByText('평일 풋살도 해요').length).toBeGreaterThan(0);
    expect(screen.getByRole('status')).toHaveTextContent('프로필이 저장되었어요');
    // 저장소에도 반영 (새로고침해도 유지) + 새 토큰으로 교체
    await waitFor(() => expect(JSON.parse(localStorage.getItem('wtp.user')).nickname).toBe('새닉네임'));
    expect(localStorage.getItem('wtp.token')).toBe(NEW_TOKEN);
  });

  test('프로필 수정: 공백만 있는 닉네임은 저장하지 않는다', async () => {
    renderApp('/my');
    fireEvent.click(await screen.findByRole('button', { name: '프로필 수정' }));
    const form = screen.getByRole('form', { name: '프로필 수정' });
    fireEvent.change(within(form).getByLabelText('닉네임'), { target: { value: '    ' } });
    fireEvent.click(within(form).getByRole('button', { name: '저장하기' }));
    expect(within(form).getByRole('alert')).toHaveTextContent('공백만으로는 만들 수 없어요');
    expect(axios.put).not.toHaveBeenCalled();
  });

  test('비밀번호 변경: 확인 불일치는 막고, 현재 비밀번호가 틀리면 서버 안내를 보여주며, 성공하면 알림', async () => {
    axios.put
      .mockRejectedValueOnce({ response: { status: 400, data: { error: '현재 비밀번호가 올바르지 않습니다.' } } })
      .mockResolvedValueOnce({ data: { message: '비밀번호를 변경했습니다.' } });
    renderApp('/my');
    fireEvent.click(await screen.findByRole('button', { name: /비밀번호 변경/ }));
    const form = screen.getByRole('form', { name: '비밀번호 변경' });
    const fill = (cur, next, confirm) => {
      fireEvent.change(within(form).getByLabelText('현재 비밀번호'), { target: { value: cur } });
      fireEvent.change(within(form).getByLabelText('새 비밀번호 (8자 이상)'), { target: { value: next } });
      fireEvent.change(within(form).getByLabelText('새 비밀번호 확인'), { target: { value: confirm } });
      fireEvent.click(within(form).getByRole('button', { name: '비밀번호 변경' }));
    };

    fill('password123', 'newpass123', 'newpass999');
    expect(within(form).getByRole('alert')).toHaveTextContent('새 비밀번호가 일치하지 않아요.');
    expect(axios.put).not.toHaveBeenCalled();

    fill('wrongpass', 'newpass123', 'newpass123');
    expect(await within(form).findByRole('alert')).toHaveTextContent('현재 비밀번호가 올바르지 않습니다.');
    expect(localStorage.getItem('wtp.token')).toBe(FAKE_TOKEN); // 400이므로 로그아웃되지 않음

    fill('password123', 'newpass123', 'newpass123');
    await waitFor(() =>
      expect(axios.put).toHaveBeenLastCalledWith(
        'http://localhost:5001/api/users/me/password',
        { current_password: 'password123', new_password: 'newpass123' },
        AUTH
      )
    );
    expect(await screen.findByRole('status')).toHaveTextContent('비밀번호가 변경되었어요');
  });

  test('다가오는 내 일정: 날짜순 카드(D-day, 동호회명, 장소)를 보여주고 누르면 동호회 상세로 간다', async () => {
    renderApp('/my');
    const list = await screen.findByRole('list', { name: '다가오는 내 일정' });
    const cards = within(list).getAllByRole('link');
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent('토요 정기 운동');
    expect(cards[0]).toHaveTextContent('잠실 셔틀콕즈');
    expect(cards[0]).toHaveTextContent('잠실 배드민턴 체육관');
    expect(cards[0]).toHaveTextContent(/D-\d+/);
    expect(cards[0]).toHaveTextContent('11월 21일');
    expect(cards[0]).toHaveAttribute('href', '/clubs/1');
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/users/me/schedules', AUTH);

    fireEvent.click(cards[0]);
    expect(await screen.findByText('다가오는 일정')).toBeInTheDocument();
  });

  test('일정이 많으면 3개만 보여주고 전체 보기 화면으로 연결된다', async () => {
    // 서버처럼 날짜 오름차순 (10월 2개, 11월 3개)
    mySchedules = [1, 2, 3, 4, 5].map((i) => mkSchedule(i, `2099-1${i <= 2 ? 0 : 1}-0${i} 10:00:00`));
    renderApp('/my');
    const list = await screen.findByRole('list', { name: '다가오는 내 일정' });
    expect(within(list).getAllByRole('link')).toHaveLength(3);
    fireEvent.click(screen.getByRole('link', { name: '전체 보기 ›' }));
    expect(await screen.findByRole('heading', { name: '다가오는 내 일정' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('link', { name: /일정 \d/ })).toHaveLength(5));
  });

  test('예정된 일정이 없으면 안내 문구를 보여준다', async () => {
    mySchedules = [];
    renderApp('/my');
    expect(await screen.findByText('참석하기로 한 예정 일정이 없어요.')).toBeInTheDocument();
  });
});

describe('종목 DB 전환 + 관리자 종목 관리', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const ADMIN = { ...ME, id: 8, nickname: '관리자', email: 'admin@test.com', is_admin: true };
  // 서버 종목: 피클볼 추가, 배구 비활성(공개 목록에서 빠짐), 풋살 → 5인 풋살로 이름 변경된 상태
  const PUBLIC_SPORTS = [
    { id: 1, name: '배드민턴', icon: '🏸', sort_order: 10 },
    { id: 2, name: '5인 풋살', icon: '⚽', sort_order: 20 },
    { id: 4, name: '농구', icon: '🏀', sort_order: 40 },
    { id: 12, name: '피클볼', icon: '🥏', sort_order: 45 },
  ];
  const ADMIN_SPORTS = [
    { id: 1, name: '배드민턴', icon: '🏸', sort_order: 10, is_active: true, venue_count: 2, approved_venue_count: 2 },
    { id: 4, name: '농구', icon: '🏀', sort_order: 40, is_active: true, venue_count: 2, approved_venue_count: 2 },
    { id: 6, name: '배구', icon: '🏐', sort_order: 60, is_active: false, venue_count: 0, approved_venue_count: 0 },
  ];
  let sportsCalls;

  function mockApi(me = ME) {
    sportsCalls = 0;
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(me));
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: me } });
      if (url.endsWith('/api/sports')) {
        sportsCalls += 1;
        return Promise.resolve({ data: PUBLIC_SPORTS });
      }
      if (url.endsWith('/api/admin/sports')) return Promise.resolve({ data: { sports: ADMIN_SPORTS } });
      if (url.endsWith('/api/admin/stats')) return Promise.resolve({ data: { users: 1, clubs: 1, venues: { total: 1, approved: 1, pending: 0, rejected: 0 } } });
      if (url.includes('/api/venues')) return Promise.resolve({ data: [] });
      return Promise.resolve({ data: { clubs: [], schedules: [] } });
    });
  }

  test('탐색 화면의 종목 칩은 GET /api/sports 목록(순서)대로 나오고, 라인 아이콘을 쓴다 (새 종목은 기본 아이콘)', async () => {
    mockApi();
    renderApp('/explore');
    const group = screen.getByRole('group', { name: '종목 필터' });
    const pickle = await within(group).findByRole('button', { name: '피클볼' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['전체', '배드민턴', '5인 풋살', '농구', '피클볼']);
    expect(within(within(group).getByRole('button', { name: '배드민턴' })).getByTestId('sport-icon-배드민턴')).toBeInTheDocument();
    // DB 에서 새로 추가된/이름이 바뀐 종목은 기본(Activity) 아이콘
    expect(within(pickle).getByTestId('sport-icon-fallback')).toBeInTheDocument();
    expect(within(within(group).getByRole('button', { name: '5인 풋살' })).getByTestId('sport-icon-fallback')).toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: /배구/ })).not.toBeInTheDocument();
  });

  test('동호회 개설의 새 장소 종목 드롭다운도 API 목록을 쓴다', async () => {
    mockApi();
    renderApp('/clubs/new');
    fireEvent.click(await screen.findByRole('tab', { name: /직접 등록하기/ }));
    const select = screen.getByLabelText('종목');
    await waitFor(() => expect(within(select).getByRole('option', { name: '피클볼' })).toBeInTheDocument());
    expect(within(select).queryByRole('option', { name: /배구/ })).not.toBeInTheDocument();
  });

  test('메인 카테고리 그리드도 API 종목으로 구성되고, 종목이 많으면 전체 종목 칸이 생긴다', async () => {
    mockApi();
    renderApp();
    expect(await screen.findByRole('button', { name: '피클볼' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /전체 종목/ })).not.toBeInTheDocument();
  });

  test('관리자 사이드바에 종목 관리 메뉴가 있고, 표에 아이콘·종목명·장소 수·활성 상태가 보인다', async () => {
    mockApi(ADMIN);
    renderApp('/admin');
    fireEvent.click(await screen.findByRole('link', { name: /종목 관리/ }));
    const table = await screen.findByRole('table', { name: '종목 목록' });
    expect(await within(table).findByText('배드민턴')).toBeInTheDocument();
    expect(within(table).getByRole('switch', { name: '배구 활성 상태' })).toHaveAttribute('aria-checked', 'false');
    expect(within(table).getByText('비활성')).toBeInTheDocument();
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('2곳');
  });

  test('새 종목 추가: 이모지 빠른 선택 후 추가하면 표에 들어가고 유저 화면용 종목 목록도 다시 불러온다', async () => {
    mockApi(ADMIN);
    axios.post.mockResolvedValueOnce({
      data: { message: "'피클볼' 종목을 추가했습니다.", sport: { id: 12, name: '피클볼', icon: '🥏', sort_order: 45, is_active: true, venue_count: 0, approved_venue_count: 0 } },
    });
    renderApp('/admin/sports');
    const form = await screen.findByRole('form', { name: '새 종목 추가' });
    fireEvent.click(within(form).getByRole('button', { name: '아이콘 🥏 선택' }));
    fireEvent.change(within(form).getByLabelText('종목명'), { target: { value: '피클볼' } });
    fireEvent.change(within(form).getByLabelText('노출 순서'), { target: { value: '45' } });
    const before = sportsCalls;
    fireEvent.click(within(form).getByRole('button', { name: '추가' }));

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith('http://localhost:5001/api/admin/sports', { icon: '🥏', name: '피클볼', sort_order: 45 }, AUTH)
    );
    const rows = within(screen.getByRole('table', { name: '종목 목록' })).getAllByRole('row');
    expect(rows.map((r) => r.textContent).join('|')).toMatch(/농구.*피클볼.*배구/); // 순서대로 끼워 넣기
    await waitFor(() => expect(sportsCalls).toBeGreaterThan(before));
  });

  test('이름 변경은 장소가 있으면 확인창(장소 종목명 동기화 안내) 후 PUT', async () => {
    mockApi(ADMIN);
    axios.put.mockResolvedValueOnce({
      data: { message: "종목을 수정했습니다. (장소 2곳의 종목명도 '농구(5x5)'(으)로 바뀌었어요)", sport: { ...ADMIN_SPORTS[1], name: '농구(5x5)' }, synced_venues: 2 },
    });
    renderApp('/admin/sports');
    fireEvent.click(await screen.findByRole('button', { name: '농구 수정' }));
    fireEvent.change(screen.getByLabelText('종목명', { selector: 'td input' }), { target: { value: '농구(5x5)' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('장소 2곳의 종목명도 함께 바뀝니다'));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/admin/sports/4', { icon: '🏀', name: '농구(5x5)', sort_order: 40 }, AUTH)
    );
    expect(await screen.findByRole('status')).toHaveTextContent('장소 2곳의 종목명도');
  });

  test('활성 토글과, 사용 중인 종목 삭제 시 비활성화로 안내', async () => {
    mockApi(ADMIN);
    axios.put
      .mockResolvedValueOnce({ data: { message: '종목을 활성화했습니다.', sport: { ...ADMIN_SPORTS[2], is_active: true } } })
      .mockResolvedValueOnce({ data: { message: '종목을 비활성화했습니다.', sport: { ...ADMIN_SPORTS[1], is_active: false } } });
    axios.delete.mockRejectedValueOnce({
      response: { status: 409, data: { error: "'농구' 종목을 쓰는 장소가 2곳 있어 삭제할 수 없어요.", venue_count: 2, can_deactivate: true } },
    });
    renderApp('/admin/sports');
    fireEvent.click(await screen.findByRole('switch', { name: '배구 활성 상태' }));
    await waitFor(() => expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/admin/sports/6', { is_active: true }, AUTH));
    await waitFor(() => expect(screen.getByRole('switch', { name: '배구 활성 상태' })).toHaveAttribute('aria-checked', 'true'));

    fireEvent.click(screen.getByRole('button', { name: '농구 삭제' }));
    await waitFor(() => expect(axios.put).toHaveBeenLastCalledWith('http://localhost:5001/api/admin/sports/4', { is_active: false }, AUTH));
    expect(window.confirm).toHaveBeenLastCalledWith(expect.stringContaining('지금 비활성화할까요?'));
    await waitFor(() => expect(screen.getByRole('switch', { name: '농구 활성 상태' })).toHaveAttribute('aria-checked', 'false'));
  });
});

describe('동네(위치) 설정: 헤더 → 바텀시트 → 현재 위치 / 동네 검색', () => {
  const region = (r1, r2, r3, type = 'B') => ({ region_type: type, region_1depth_name: r1, region_2depth_name: r2, region_3depth_name: r3 });
  const ADDRESS_DOCS = {
    역삼동: [{ address_name: '서울 강남구 역삼동', x: '127.0365', y: '37.5006', address: region('서울', '강남구', '역삼동') }],
    신사동: [
      { address_name: '서울 강남구 신사동', x: '127.0203', y: '37.5240', address: region('서울', '강남구', '신사동') },
      { address_name: '서울 관악구 신사동', x: '126.9170', y: '37.4877', address: region('서울', '관악구', '신사동') },
    ],
    정자동: [{ address_name: '경기 성남시 분당구 정자동', x: '127.11', y: '37.36', address: region('경기', '성남시 분당구', '정자동') }],
  };
  const kakaoState = {};

  function installFakeKakaoServices() {
    Object.assign(kakaoState, { regionCalls: [] });
    window.kakao = {
      maps: {
        load: (cb) => cb(),
        services: {
          Status: { OK: 'OK', ZERO_RESULT: 'ZERO_RESULT' },
          Geocoder: class {
            coord2RegionCode(lng, lat, cb) {
              kakaoState.regionCalls.push([lat, lng]);
              if (lat > 37.51) cb([region('서울특별시', '송파구', '잠실동'), region('서울특별시', '송파구', '잠실본동', 'H')], 'OK');
              else cb([region('서울특별시', '강남구', '역삼1동', 'H'), region('서울특별시', '강남구', '역삼동')], 'OK');
            }
            addressSearch(query, cb) {
              const docs = ADDRESS_DOCS[query];
              cb(docs || [], docs ? 'OK' : 'ZERO_RESULT');
            }
          },
          Places: class {
            keywordSearch(query, cb) {
              if (query === '잠실역') cb([{ id: '1', place_name: '잠실역 2호선', address_name: '서울 송파구 잠실동 40', x: '127.1000', y: '37.5133' }], 'OK');
              else cb([], 'ZERO_RESULT');
            }
          },
        },
      },
    };
  }

  const openSheet = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /동네 설정/ }));
    return screen.findByRole('dialog', { name: '동네 설정' });
  };
  const searchRegion = (sheet, q) => fireEvent.change(within(sheet).getByLabelText('동네 이름으로 검색'), { target: { value: q } });

  afterEach(() => {
    delete window.kakao;
    delete navigator.geolocation;
  });

  test('저장된 위치가 없으면 기본 동네(송파구 잠실동)를 보여주고, 헤더를 누르면 설정 시트가 열린다', async () => {
    renderApp();
    expect(screen.getByRole('button', { name: /송파구 잠실동/ })).toHaveAttribute('aria-haspopup', 'dialog');
    const sheet = await openSheet();
    expect(within(sheet).getByText('송파구 잠실동')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: '현재 위치로 설정' })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: '동네 설정 닫기' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('동네 이름으로 검색해 고르면 헤더가 바뀌고 새로고침해도 유지된다', async () => {
    installFakeKakaoServices();
    const { unmount } = renderApp();
    const sheet = await openSheet();
    searchRegion(sheet, '역삼동');
    fireEvent.click(await within(sheet).findByRole('button', { name: /강남구 역삼동/ }));

    expect(await screen.findByRole('button', { name: /강남구 역삼동/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent("'강남구 역삼동'(으)로 동네를 바꿨어요");
    expect(JSON.parse(localStorage.getItem('wtp.location'))).toEqual({ label: '강남구 역삼동', lat: 37.5006, lng: 127.0365, source: 'search' });

    // 새로고침: 메모리 캐시를 비우고 다시 그려도 localStorage 에서 복원
    unmount();
    resetUserLocation();
    renderApp();
    expect(screen.getByRole('button', { name: /강남구 역삼동/ })).toBeInTheDocument();
  });

  test('검색 후보를 여러 개 보여주고, 시 단위 지역은 일반구 + 동으로, 장소명은 좌표로 동네를 찾는다', async () => {
    installFakeKakaoServices();
    renderApp();
    const sheet = await openSheet();

    searchRegion(sheet, '신사동');
    const list = await within(sheet).findByRole('list', { name: '동네 검색 결과' });
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual([
      '강남구 신사동서울 강남구 신사동',
      '관악구 신사동서울 관악구 신사동',
    ]);

    searchRegion(sheet, '정자동');
    expect(await within(sheet).findByRole('button', { name: /분당구 정자동/ })).toBeInTheDocument();

    searchRegion(sheet, '없는동네');
    expect(await within(sheet).findByText("'없는동네'에 해당하는 동네를 찾지 못했어요.")).toBeInTheDocument();

    // 주소 검색 결과가 없으면 장소 검색 → 고를 때 좌표로 '구 + 동'
    searchRegion(sheet, '잠실역');
    fireEvent.click(await within(sheet).findByRole('button', { name: /잠실역 2호선/ }));
    expect(await screen.findByRole('status')).toHaveTextContent("'송파구 잠실동'(으)로 동네를 바꿨어요");
    expect(kakaoState.regionCalls).toEqual([[37.5133, 127.1]]);
  });

  test("'현재 위치로 설정'은 GPS 좌표를 법정동 기준 '구 + 동'으로 바꿔 저장한다", async () => {
    installFakeKakaoServices();
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: jest.fn((ok) => ok({ coords: { latitude: 37.5, longitude: 127.03 } })) },
      configurable: true,
    });
    renderApp();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '현재 위치로 설정' }));

    expect(await screen.findByRole('button', { name: /강남구 역삼동/ })).toBeInTheDocument(); // 행정동(역삼1동)이 아니라 법정동
    expect(JSON.parse(localStorage.getItem('wtp.location'))).toMatchObject({ label: '강남구 역삼동', lat: 37.5, lng: 127.03, source: 'gps' });
  });

  test('위치 권한을 거부하면 안내 메시지를 보여주고 동네는 그대로 둔다', async () => {
    installFakeKakaoServices();
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: jest.fn((ok, fail) => fail({ code: 1 })) },
      configurable: true,
    });
    renderApp();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '현재 위치로 설정' }));

    expect(await within(sheet).findByRole('alert')).toHaveTextContent('위치 권한이 꺼져 있어요');
    expect(screen.getByRole('button', { name: /송파구 잠실동/ })).toBeInTheDocument();
    expect(localStorage.getItem('wtp.location')).toBeNull();
  });

  test('카카오맵을 못 불러오면 동네 검색 대신 안내를 보여준다', async () => {
    renderApp();
    const sheet = await openSheet();
    searchRegion(sheet, '역삼동');
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('카카오맵을 불러오지 못해');
  });

  test('메인 장소 목록은 설정한 동네에서 가까운 순으로, 거리와 함께 보여준다', async () => {
    localStorage.setItem('wtp.location', JSON.stringify({ label: '성동구 성수동', lat: 37.5445, lng: 127.0557 }));
    axios.get.mockImplementation((url) =>
      Promise.resolve({
        data: [
          { id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴', address: '서울 송파구', lat: 37.5154, lng: 127.073, club_count: 2 },
          { id: 3, name: '좌표 없는 체육관', sport: '농구', address: '서울', club_count: 0 },
          { id: 2, name: '성수 루프탑 풋살장', sport: '풋살', address: '서울 성동구', lat: 37.5445, lng: 127.0557, club_count: 1 },
        ],
      })
    );
    renderApp();
    expect(await screen.findByRole('heading', { name: '성수 루프탑 풋살장' })).toBeInTheDocument();
    expect(screen.getByText('성동구 성수동 기준 가까운 순')).toBeInTheDocument();
    const section = screen.getByRole('heading', { name: '내 주변 운동 장소' }).closest('section'); // eslint-disable-line testing-library/no-node-access
    const names = within(section).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(['성수 루프탑 풋살장', '잠실 배드민턴 체육관', '좌표 없는 체육관']);
    expect(within(section).getByText('10m')).toBeInTheDocument();
    expect(within(section).getByText('3.6km')).toBeInTheDocument();
  });
});

describe('위치 헬퍼', () => {
  const { regionLabel, formatDistance, distanceKm, withDistance } = jest.requireActual('./location/geo');
  const r = (a, b, c) => ({ region_1depth_name: a, region_2depth_name: b, region_3depth_name: c });

  test("행정구역을 '구 + 동' / '시 + 동' 라벨로", () => {
    expect(regionLabel(r('서울특별시', '강남구', '역삼동'))).toBe('강남구 역삼동');
    expect(regionLabel(r('경기도', '성남시 분당구', '정자동'))).toBe('분당구 정자동');
    expect(regionLabel(r('경기도', '화성시', '반송동'))).toBe('화성시 반송동');
    expect(regionLabel(r('경기도', '가평군', '가평읍'))).toBe('가평군 가평읍');
    expect(regionLabel(r('세종특별자치시', '', '보람동'))).toBe('세종시 보람동');
    expect(regionLabel(r('서울', '강남구', ''))).toBe('서울 강남구');
    expect(regionLabel({ ...r('서울', '관악구', ''), region_3depth_h_name: '신사동' })).toBe('관악구 신사동');
  });

  test('거리 계산·표시·정렬', () => {
    expect(distanceKm({ lat: 37.5, lng: 127 }, { lat: 37.5, lng: 127 })).toBe(0);
    expect(distanceKm({ lat: 37.5, lng: 127 }, { lat: 37.6, lng: 127 })).toBeCloseTo(11.12, 1);
    expect(distanceKm({ lat: 37.5, lng: 127 }, { name: '좌표 없음' })).toBeNull();
    expect(formatDistance(0.3456)).toBe('350m');
    expect(formatDistance(1.234)).toBe('1.2km');
    expect(formatDistance(23.6)).toBe('24km');
    expect(formatDistance(null)).toBe('');
    const sorted = withDistance([{ id: 'far', lat: 38, lng: 127 }, { id: 'none' }, { id: 'near', lat: 37.51, lng: 127 }], { lat: 37.5, lng: 127 });
    expect(sorted.map((v) => v.id)).toEqual(['near', 'far', 'none']);
  });
});

describe('동호회 급구 3차: 운영진 화면과 내 일정', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const GS = {
    id: 31, club_id: 1, title: '토요 복식 급구', description: null, start_at: '2099-11-21 09:00:00', end_at: '2099-11-21 12:00:00',
    venue: { id: 1, name: '잠실 배드민턴 체육관', address: '서울 송파구' }, capacity: 12, fee: 5000, rsvp_deadline: null,
    counts: { attend: 8, maybe: 0, absent: 0 }, my_response: null,
    guest: { slots: 3, approved: 1, pending: 2, open: true },
    is_closed: false, close_reason: null, can_vote: true, can_attend: true, created_by: { id: 1, nickname: '민수' },
  };
  const GS_ATTENDEES = { attend: [{ user_id: 1, nickname: '민수' }], maybe: [], absent: [], guests: [{ guest_id: 100, user_id: 21, nickname: '게스트지호' }] };
  const APPS = [
    { id: 101, status: 'pending', message: '복식 가능해요', created_at: '2026-12-20 01:00:00', user: { id: 22, nickname: '하늘', profile_image: null } },
    { id: 102, status: 'pending', message: null, created_at: '2026-12-20 02:00:00', user: { id: 23, nickname: '바다', profile_image: null } },
  ];
  const listResponse = (canManage, schedules = [GS]) => ({
    club: { id: 1, name: '잠실 셔틀콕즈', venue_id: 1, venue_name: '잠실 배드민턴 체육관', venue_status: 'approved', sport: '배드민턴', member_count: 5, max_members: 30 },
    my_role: canManage ? 'admin' : 'member',
    my_role_label: canManage ? '회장' : '회원',
    can_manage: canManage,
    can_access_manage: canManage,
    schedules,
  });

  function mockGets({ canManage = true, schedule = GS, apps = APPS } = {}) {
    let current = { ...schedule, attendees: GS_ATTENDEES };
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.includes('/api/clubs/1/schedules')) return Promise.resolve({ data: listResponse(canManage, [schedule]) });
      if (url.includes(`/api/schedules/${schedule.id}/guest-applications`)) {
        return Promise.resolve({ data: { guest_slots: schedule.guest.slots, guest_count: schedule.guest.approved, applications: apps } });
      }
      if (url.endsWith(`/api/schedules/${schedule.id}`)) return Promise.resolve({ data: { schedule: current } });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
    return { setDetail: (s) => { current = s; } };
  }

  beforeEach(() => {
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(ME));
  });

  async function openSheet() {
    renderApp('/clubs/1');
    fireEvent.click(await screen.findByRole('button', { name: /토요 복식 급구/ }));
    return screen.findByRole('dialog');
  }

  test('일정 카드에 급구 현황(확정/모집 인원, 승인 대기)이 보이고, 참석 인원은 게스트를 합쳐 센다', async () => {
    mockGets();
    renderApp('/clubs/1');
    const card = await screen.findByRole('button', { name: /토요 복식 급구/ });
    expect(card).toHaveTextContent('게스트 필요 1/3 · 대기 2');
    expect(card).toHaveTextContent('9 / 12명');
  });

  test('운영진: 바텀시트에서 승인 대기 신청을 보고 승인하면 PUT 후 일정을 다시 받는다', async () => {
    const api = mockGets();
    const sheet = await openSheet();
    const section = await within(sheet).findByTestId('guest-section');
    expect(section).toHaveTextContent('게스트1 / 3모집중');
    expect(within(section).getByRole('list', { name: '게스트 목록' })).toHaveTextContent('게스트지호');
    const list = await within(section).findByRole('list', { name: '게스트 신청 목록' });
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/schedules/31/guest-applications?status=pending', AUTH);
    expect(list).toHaveTextContent('하늘');
    expect(list).toHaveTextContent('“복식 가능해요”');
    expect(list).toHaveTextContent('바다');

    axios.put.mockResolvedValueOnce({ data: { message: '참여를 확정했어요.', application: { ...APPS[0], status: 'approved' } } });
    api.setDetail({
      ...GS, guest: { slots: 3, approved: 2, pending: 1, open: true },
      attendees: { ...GS_ATTENDEES, guests: [...GS_ATTENDEES.guests, { user_id: 22, nickname: '하늘' }] },
    });
    fireEvent.click(within(list).getByRole('button', { name: '하늘 승인' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/schedules/31/guest-applications/101', { status: 'approved' }, AUTH)
    );
    await waitFor(() => expect(within(section).getByRole('list', { name: '게스트 목록' })).toHaveTextContent('하늘'));
    expect(within(section).getByRole('list', { name: '게스트 신청 목록' })).not.toHaveTextContent('하늘');
    expect(screen.getByRole('status')).toHaveTextContent('참여를 확정했어요.');
    expect(screen.getByRole('button', { name: /토요 복식 급구 11월 21일/ })).toHaveTextContent('게스트 필요 2/3 · 대기 1');
  });

  test('운영진: 거절은 확인창을 거치고(취소하면 아무 일 없음), 인원이 차서 409면 안내 후 목록을 새로 받는다', async () => {
    mockGets();
    const sheet = await openSheet();
    const list = await within(sheet).findByRole('list', { name: '게스트 신청 목록' });

    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(within(list).getByRole('button', { name: '바다 거절' }));
    expect(axios.put).not.toHaveBeenCalled();

    axios.put.mockResolvedValueOnce({ data: { message: '참여 신청을 거절했어요.', application: { ...APPS[1], status: 'rejected' } } });
    fireEvent.click(within(list).getByRole('button', { name: '바다 거절' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/schedules/31/guest-applications/102', { status: 'rejected' }, AUTH)
    );
    await waitFor(() => expect(within(sheet).getByRole('list', { name: '게스트 신청 목록' })).not.toHaveTextContent('바다'));

    axios.put.mockRejectedValueOnce({ response: { status: 409, data: { error: '게스트 자리나 일정 정원이 모두 찼어요. 인원을 늘린 뒤 승인해 주세요.' } } });
    const before = axios.get.mock.calls.filter(([u]) => u.includes('guest-applications')).length;
    fireEvent.click(within(sheet).getByRole('button', { name: '하늘 승인' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('인원을 늘린 뒤 승인해 주세요');
    await waitFor(() => expect(axios.get.mock.calls.filter(([u]) => u.includes('guest-applications')).length).toBe(before + 1));
  });

  test('운영진: 확정된 게스트를 확인창을 거쳐 취소하면 DELETE 후 일정을 다시 받는다', async () => {
    const api = mockGets();
    const sheet = await openSheet();
    const section = await within(sheet).findByTestId('guest-section');

    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(within(section).getByRole('button', { name: '게스트지호 확정 취소' }));
    expect(axios.delete).not.toHaveBeenCalled();

    axios.delete.mockResolvedValueOnce({ data: { message: '게스트 확정을 취소했어요.' } });
    api.setDetail({ ...GS, guest: { slots: 3, approved: 0, pending: 2, open: true }, attendees: { ...GS_ATTENDEES, guests: [] } });
    fireEvent.click(within(section).getByRole('button', { name: '게스트지호 확정 취소' }));
    await waitFor(() =>
      expect(axios.delete).toHaveBeenCalledWith('http://localhost:5001/api/schedules/31/guest-applications/100', AUTH)
    );
    expect(await within(section).findByText('아직 확정된 게스트가 없어요.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('게스트 확정을 취소했어요.');
  });

  test('운영진: 게스트 취소가 실패하면 칸 안에 안내하고, 이미 취소된 게스트(409)면 알리고 명단을 새로 받는다', async () => {
    const api = mockGets();
    const sheet = await openSheet();
    const section = await within(sheet).findByTestId('guest-section');
    axios.delete.mockRejectedValueOnce({ response: { status: 500, data: { error: '서버 오류' } } });
    fireEvent.click(within(section).getByRole('button', { name: '게스트지호 확정 취소' }));
    expect(await within(section).findByRole('alert')).toBeInTheDocument();
    expect(within(section).getByRole('list', { name: '게스트 목록' })).toHaveTextContent('게스트지호');

    axios.delete.mockRejectedValueOnce({ response: { status: 409, data: { error: '이미 취소된 게스트예요.' } } });
    api.setDetail({ ...GS, guest: { slots: 3, approved: 0, pending: 2, open: true }, attendees: { ...GS_ATTENDEES, guests: [] } });
    fireEvent.click(within(section).getByRole('button', { name: '게스트지호 확정 취소' }));
    expect(await within(section).findByText('아직 확정된 게스트가 없어요.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('이미 취소된 게스트예요.');
  });

  test('일반 회원과 지난 일정에는 게스트 확정 취소 버튼이 없다', async () => {
    mockGets({ canManage: false, schedule: { ...GS, my_response: 'attend' } });
    let sheet = await openSheet();
    expect(await within(sheet).findByRole('list', { name: '게스트 목록' })).toHaveTextContent('게스트지호');
    expect(within(sheet).queryByRole('button', { name: /확정 취소/ })).not.toBeInTheDocument();
    cleanup();

    mockGets({ schedule: { ...GS, close_reason: 'started', is_closed: true, can_vote: false, can_attend: false } });
    sheet = await openSheet();
    expect(await within(sheet).findByRole('list', { name: '게스트 목록' })).toHaveTextContent('게스트지호');
    expect(within(sheet).queryByRole('button', { name: /확정 취소/ })).not.toBeInTheDocument();
  });

  test('일반 회원: 투표 전에는 게스트 명단을 감추고, 신청 목록·승인 버튼은 없다', async () => {
    mockGets({ canManage: false });
    const sheet = await openSheet();
    const section = await within(sheet).findByTestId('guest-section');
    expect(section).toHaveTextContent('게스트1 / 3');
    expect(within(section).queryByRole('list', { name: '게스트 목록' })).not.toBeInTheDocument();
    expect(within(section).queryByRole('list', { name: '게스트 신청 목록' })).not.toBeInTheDocument();
    expect(axios.get.mock.calls.some(([u]) => u.includes('guest-applications'))).toBe(false);
  });

  test('게스트를 받지 않는 일정: 회원에게는 게스트 칸이 없고, 운영진에게는 켜기 버튼만 보인다', async () => {
    const OFF = { ...GS, guest: { slots: null, approved: 0, pending: 0, open: false } };
    mockGets({ canManage: false, schedule: OFF });
    let sheet = await openSheet();
    await within(sheet).findByText('참석 여부를 알려주세요');
    expect(within(sheet).queryByTestId('guest-section')).not.toBeInTheDocument();
    cleanup();

    mockGets({ schedule: OFF });
    sheet = await openSheet();
    const section = await within(sheet).findByTestId('guest-section');
    expect(section).toHaveTextContent('게스트 필요 꺼짐');
    expect(within(section).getByRole('button', { name: '게스트 필요 켜기' })).toBeInTheDocument();
    expect(within(section).queryByRole('list', { name: '게스트 목록' })).not.toBeInTheDocument();
    expect(axios.get.mock.calls.some(([u]) => u.includes('guest-applications'))).toBe(false);
  });

  test("운영진: 일정 창에서 그 날짜만 '게스트 필요'를 켜고 인원을 정한다", async () => {
    const OFF = { ...GS, guest: { slots: null, approved: 0, pending: 0, open: false } };
    const api = mockGets({ schedule: OFF });
    const sheet = await openSheet();
    const section = await within(sheet).findByTestId('guest-section');
    fireEvent.click(within(section).getByRole('button', { name: '게스트 필요 켜기' }));
    expect(within(section).getByTestId('guest-need-count')).toHaveTextContent('1');
    expect(within(section).getByRole('button', { name: '한 명 줄이기' })).toBeDisabled();
    fireEvent.click(within(section).getByRole('button', { name: '한 명 늘리기' }));
    expect(within(section).getByTestId('guest-need-count')).toHaveTextContent('2');

    const ON = { ...GS, guest: { slots: 2, approved: 0, pending: 0, open: true }, attendees: GS_ATTENDEES };
    axios.put.mockResolvedValueOnce({ data: { message: "'게스트 필요'를 켰어요. (2명)", schedule: ON } });
    api.setDetail(ON);
    fireEvent.click(within(section).getByRole('button', { name: '2명 게스트 받기' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/schedules/31/guest-slots', { guest_slots: 2 }, AUTH)
    );
    expect(await screen.findByRole('status')).toHaveTextContent("'게스트 필요'를 켰어요. (2명)");
    await waitFor(() => expect(within(sheet).getByTestId('guest-section')).toHaveTextContent('게스트0 / 2모집중'));
    expect(within(sheet).getByRole('button', { name: '게스트 필요 끄기' })).toBeInTheDocument();
  });

  test("운영진: '게스트 필요' 끄기는 null 을 보내고, 서버 오류는 칸 안에 보여 준다", async () => {
    mockGets();
    const sheet = await openSheet();
    const section = await within(sheet).findByTestId('guest-section');
    expect(section).toHaveTextContent('꺼도 이미 확정된 게스트 1명은 그대로 참여해요.');
    axios.put.mockRejectedValueOnce({ response: { status: 409, data: { error: '이미 시작했거나 지난 일정은 바꿀 수 없습니다.' } } });
    fireEvent.click(within(section).getByRole('button', { name: '게스트 필요 끄기' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/schedules/31/guest-slots', { guest_slots: null }, AUTH)
    );
    expect(await within(section).findByText('이미 시작했거나 지난 일정은 바꿀 수 없습니다.')).toBeInTheDocument();
  });

  test('지난 일정에는 게스트 필요 켜기·끄기가 없다', async () => {
    mockGets({ schedule: { ...GS, close_reason: 'started', is_closed: true, can_vote: false, can_attend: false } });
    const sheet = await openSheet();
    const section = await within(sheet).findByTestId('guest-section');
    expect(within(section).queryByTestId('guest-need')).not.toBeInTheDocument();
  });

  test('새 일정: 반복을 고르면 요일·주기·끝나는 날로 미리보기를 보여 주고 repeat 를 보낸다 (게스트·투표 마감 없음)', async () => {
    mockGets();
    axios.post.mockResolvedValueOnce({ data: { message: '반복 일정 4개를 등록했습니다.', count: 4, schedule_ids: [1, 2, 3, 4], schedule: { id: 1 } } });
    renderApp('/clubs/1/schedules/new');
    fireEvent.change(await screen.findByLabelText('일정 제목 *'), { target: { value: '화목 정기 운동' } });
    fireEvent.change(screen.getByLabelText('모임 날짜 *'), { target: { value: '2099-12-22' } }); // 화요일
    expect(screen.getByRole('button', { name: '한 번만' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText(/^게스트 필요/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '반복' }));
    const days = within(screen.getByRole('group', { name: '반복 요일' }));
    expect(days.getByRole('button', { name: '화' })).toHaveAttribute('aria-pressed', 'true'); // 모임 날짜의 요일
    fireEvent.click(days.getByRole('button', { name: '목' }));
    // 기본은 끝나는 날 없이 계속 반복. 끝나는 날을 정하면 날짜 칸이 열린다
    expect(screen.queryByLabelText('반복 끝나는 날')).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('group', { name: '끝나는 날' })).getByRole('button', { name: '끝나는 날 정하기' }));
    expect(screen.getByLabelText('반복 끝나는 날')).toHaveValue('2100-02-15'); // 기본 8주
    fireEvent.change(screen.getByLabelText('반복 끝나는 날'), { target: { value: '2100-01-04' } });
    expect(screen.getByTestId('repeat-preview')).toHaveTextContent('일정 4개가 만들어져요 · 12월 22일 (화) ~ 12월 31일 (목)');

    // 반복에는 게스트 필요·투표 마감 칸이 없다
    expect(screen.queryByLabelText(/^게스트 필요/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('투표 마감 (선택)')).not.toBeInTheDocument();
    expect(screen.getByText(/게스트는 매주 필요한 게 아니라서/)).toBeInTheDocument();

    fireEvent.click(within(screen.getByRole('group', { name: '반복 주기' })).getByRole('button', { name: '격주' }));
    expect(screen.getByTestId('repeat-preview')).toHaveTextContent('일정 2개가 만들어져요');

    fireEvent.click(screen.getByRole('button', { name: '일정 등록하기' }));
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    const [url, body] = axios.post.mock.calls[0];
    expect(url).toBe('http://localhost:5001/api/clubs/1/schedules');
    expect(body).toMatchObject({
      title: '화목 정기 운동',
      start_at: '2099-12-22T19:00',
      repeat: { weekdays: [2, 4], interval_weeks: 2, until: '2100-01-04' },
    });
    expect(body).not.toHaveProperty('guest_slots');
    expect(body.rsvp_deadline).toBeUndefined();
  });

  test('새 일정: 반복을 먼저 고르고 날짜를 바꾸면, 직접 고르기 전까지는 요일이 새 날짜를 따라간다 (2026-12-27)', async () => {
    mockGets();
    renderApp('/clubs/1/schedules/new');
    fireEvent.click(await screen.findByRole('button', { name: '반복' }));
    fireEvent.change(screen.getByLabelText('모임 날짜 *'), { target: { value: '2099-12-22' } }); // 화요일
    const days = within(screen.getByRole('group', { name: '반복 요일' }));
    const picked = () => days.getAllByRole('button', { pressed: true }).map((b) => b.textContent);
    expect(picked()).toEqual(['화']);
    fireEvent.click(within(screen.getByRole('group', { name: '끝나는 날' })).getByRole('button', { name: '끝나는 날 정하기' }));
    expect(screen.getByLabelText('반복 끝나는 날')).toHaveValue('2100-02-15');

    // 요일·끝나는 날을 직접 고른 뒤에는 날짜를 바꿔도 그대로 둔다
    fireEvent.click(days.getByRole('button', { name: '목' }));
    fireEvent.change(screen.getByLabelText('반복 끝나는 날'), { target: { value: '2100-01-31' } });
    fireEvent.change(screen.getByLabelText('모임 날짜 *'), { target: { value: '2099-12-23' } }); // 수요일
    expect(picked()).toEqual(['화', '목']);
    expect(screen.getByLabelText('반복 끝나는 날')).toHaveValue('2100-01-31');
  });

  test('새 일정: 반복 요일을 모두 빼면 등록을 막고, 한 번만으로 돌아가면 게스트 칸이 다시 보인다', async () => {
    mockGets();
    renderApp('/clubs/1/schedules/new');
    fireEvent.change(await screen.findByLabelText('일정 제목 *'), { target: { value: '번개' } });
    fireEvent.change(screen.getByLabelText('모임 날짜 *'), { target: { value: '2099-12-22' } });
    fireEvent.click(screen.getByRole('button', { name: '반복' }));
    fireEvent.click(within(screen.getByRole('group', { name: '반복 요일' })).getByRole('button', { name: '화' }));
    expect(screen.getByTestId('repeat-preview')).toHaveTextContent('반복할 요일을 하나 이상 골라 주세요.');
    fireEvent.click(screen.getByRole('button', { name: '일정 등록하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('반복할 요일을 하나 이상 골라 주세요.');
    expect(axios.post).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '한 번만' }));
    expect(screen.queryByTestId('repeat-section')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^게스트 필요/)).toBeInTheDocument();
  });

  test('새 일정: 반복의 기본은 끝나는 날 없이 계속 반복이고, until 없이 보낸다', async () => {
    mockGets();
    axios.post.mockResolvedValueOnce({
      data: { message: '반복 일정을 등록했습니다.', count: 16, schedule_ids: [1], schedule: { id: 1 }, repeat_id: 3, endless: true },
    });
    renderApp('/clubs/1/schedules/new');
    fireEvent.change(await screen.findByLabelText('일정 제목 *'), { target: { value: '화목 정기 운동' } });
    fireEvent.change(screen.getByLabelText('모임 날짜 *'), { target: { value: '2099-12-22' } }); // 화요일
    fireEvent.click(screen.getByRole('button', { name: '반복' }));
    fireEvent.click(within(screen.getByRole('group', { name: '반복 요일' })).getByRole('button', { name: '목' }));
    expect(within(screen.getByRole('group', { name: '끝나는 날' })).getByRole('button', { name: '계속 반복' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('repeat-preview')).toHaveTextContent('앞으로 8주치 16개를 먼저 만들고, 그 뒤로도 계속 이어서 만들어요 · 첫 일정 12월 22일 (화)');

    fireEvent.click(screen.getByRole('button', { name: '일정 등록하기' }));
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    const body = axios.post.mock.calls[0][1];
    expect(body.repeat).toEqual({ weekdays: [2, 4], interval_weeks: 1 });
    expect(await screen.findByText(/반복 일정이 등록되었어요 🎉 앞으로 8주치 16개를 만들었고/)).toBeInTheDocument();
  });

  test("반복 일정 수정: '앞으로 전부'를 고르면 날짜를 잠그고 게스트·투표 마감 없이 scope 를 보낸다", async () => {
    const repeated = { ...GS, guest: { slots: null, approved: 0, pending: 0, open: false }, repeat: { id: 3, weekdays: [6, 2], interval_weeks: 1, until: null, active: true, custom: false } };
    mockGets({ schedule: repeated });
    axios.put.mockResolvedValueOnce({ data: { message: '이 날짜부터 반복 일정 7개를 수정했습니다.', updated: 7, skipped: 0, schedule: repeated } });
    renderApp('/clubs/1/schedules/31/edit');
    await waitFor(() => expect(screen.getByLabelText('일정 제목 *')).toHaveValue('토요 복식 급구'));
    const scope = within(screen.getByRole('group', { name: '수정 범위' }));
    expect(screen.getByTestId('edit-scope')).toHaveTextContent('매주 화·토 반복 일정');
    expect(scope.getByRole('button', { name: '이 날짜만' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('투표 마감 (선택)')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('모임 날짜 *'), { target: { value: '2099-11-24' } });
    fireEvent.click(scope.getByRole('button', { name: '앞으로 전부' }));
    expect(screen.getByLabelText('모임 날짜 *')).toBeDisabled();
    expect(screen.getByLabelText('모임 날짜 *')).toHaveValue('2099-11-21'); // 원래 날짜로 돌아간다
    expect(screen.queryByLabelText('투표 마감 (선택)')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^게스트 필요/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('시작 시간 *'), { target: { value: '10:00' } });
    fireEvent.click(screen.getByRole('button', { name: '수정 완료' }));
    await waitFor(() => expect(axios.put).toHaveBeenCalled());
    const [url, body] = axios.put.mock.calls[0];
    expect(url).toBe('http://localhost:5001/api/schedules/31');
    expect(body).toMatchObject({ scope: 'following', start_at: '2099-11-21T10:00' });
    expect(body).not.toHaveProperty('guest_slots');
    expect(body.rsvp_deadline).toBeUndefined();
    expect(await screen.findByText('이 날짜부터 반복 일정 7개를 수정했습니다.')).toBeInTheDocument();
  });

  test("반복 일정 수정: '이 날짜만'은 scope: 'one' 으로 보낸다", async () => {
    const repeated = { ...GS, repeat: { id: 3, weekdays: [6], interval_weeks: 2, until: '2100-01-30', active: true, custom: false } };
    mockGets({ schedule: repeated });
    axios.put.mockResolvedValueOnce({ data: { message: '이 날짜 일정만 수정했습니다.', schedule: repeated } });
    renderApp('/clubs/1/schedules/31/edit');
    await waitFor(() => expect(screen.getByLabelText('일정 제목 *')).toHaveValue('토요 복식 급구'));
    expect(screen.getByTestId('edit-scope')).toHaveTextContent('격주 토 반복 일정');
    fireEvent.click(screen.getByRole('button', { name: '수정 완료' }));
    await waitFor(() => expect(axios.put).toHaveBeenCalled());
    expect(axios.put.mock.calls[0][1]).toMatchObject({ scope: 'one', guest_slots: 3 });
  });

  test('반복으로 만든 일정 창: 반복 정보를 보여 주고, 운영진은 반복 그만하기를 누를 수 있다', async () => {
    const repeated = { ...GS, repeat: { id: 3, weekdays: [2, 6], interval_weeks: 1, until: null, active: true, custom: true } };
    mockGets({ schedule: repeated });
    axios.post.mockResolvedValueOnce({ data: { message: '반복을 그만했어요. 앞으로의 일정 5개를 지웠어요.', removed: 5, kept: 1 } });
    renderApp('/clubs/1');
    fireEvent.click(await screen.findByRole('button', { name: /토요 복식 급구/ }));
    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByTestId('repeat-info')).toHaveTextContent('매주 화·토 반복 · 이 날짜만 바꿈');
    fireEvent.click(within(sheet).getByRole('button', { name: '반복 그만하기' }));
    await waitFor(() => expect(axios.post).toHaveBeenCalledWith('http://localhost:5001/api/schedule-repeats/3/stop', {}, AUTH));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('이 반복을 그만할까요?'));
    expect(await screen.findByText('반복을 그만했어요. 앞으로의 일정 5개를 지웠어요.')).toBeInTheDocument();
  });

  test('일반 회원에게는 반복 그만하기가 없고, 그만둔 반복은 그렇게 보인다', async () => {
    const repeated = { ...GS, repeat: { id: 3, weekdays: [6], interval_weeks: 1, until: '2100-01-30', active: false, custom: false } };
    mockGets({ schedule: repeated, canManage: false });
    renderApp('/clubs/1');
    fireEvent.click(await screen.findByRole('button', { name: /토요 복식 급구/ }));
    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByTestId('repeat-info')).toHaveTextContent('매주 토 반복 · 1월 30일 (토)까지 · 반복 그만둠');
    expect(within(sheet).queryByRole('button', { name: '반복 그만하기' })).not.toBeInTheDocument();
  });

  test('일정 수정 화면에는 한 번만·반복 고르기가 없다', async () => {
    mockGets();
    renderApp('/clubs/1/schedules/31/edit');
    await waitFor(() => expect(screen.getByLabelText('일정 제목 *')).toHaveValue('토요 복식 급구'));
    expect(screen.queryByRole('group', { name: '일정 방식' })).not.toBeInTheDocument();
  });

  test('새 일정: 급구를 켜고 인원을 넣으면 guest_slots 를 보내고, 정원보다 많으면 막는다', async () => {
    mockGets();
    axios.post.mockResolvedValueOnce({ data: { message: '새 일정이 등록되었습니다.', schedule: { id: 40 } } });
    renderApp('/clubs/1/schedules/new');
    fireEvent.change(await screen.findByLabelText('일정 제목 *'), { target: { value: '급구 번개' } });
    fireEvent.change(screen.getByLabelText('모임 날짜 *'), { target: { value: '2099-12-20' } });
    fireEvent.change(screen.getByLabelText('정원 (명)'), { target: { value: '4' } });
    expect(screen.queryByLabelText('게스트 인원 (명)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/^게스트 필요/));
    expect(screen.getByLabelText('게스트 인원 (명)')).toHaveValue(1);

    fireEvent.change(screen.getByLabelText('게스트 인원 (명)'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: '일정 등록하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('게스트 인원은 정원보다 많을 수 없어요.');
    expect(axios.post).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('게스트 인원 (명)'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '일정 등록하기' }));
    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        'http://localhost:5001/api/clubs/1/schedules',
        expect.objectContaining({ title: '급구 번개', capacity: 4, guest_slots: 2 }),
        AUTH
      )
    );
  });

  test('일정 수정: 급구 값이 채워지고, 끄면 guest_slots: null 을 보낸다 (확정 게스트는 남는다는 안내)', async () => {
    mockGets();
    axios.put.mockResolvedValueOnce({ data: { message: '일정을 수정했습니다.', schedule: GS } });
    renderApp('/clubs/1/schedules/31/edit');
    await waitFor(() => expect(screen.getByLabelText('일정 제목 *')).toHaveValue('토요 복식 급구'));
    expect(screen.getByLabelText(/^게스트 필요/)).toBeChecked();
    expect(screen.getByLabelText('게스트 인원 (명)')).toHaveValue(3);
    expect(screen.getByText(/지금 확정된 게스트 1명/)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/^게스트 필요/));
    expect(screen.getByText("'게스트 필요'를 꺼도 이미 확정된 게스트 1명은 그대로 참여해요.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '수정 완료' }));
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(
        'http://localhost:5001/api/schedules/31',
        expect.objectContaining({ title: '토요 복식 급구', guest_slots: null }),
        AUTH
      )
    );
  });

  test('일정 수정: 확정된 게스트보다 적은 급구 인원은 막는다', async () => {
    mockGets({ schedule: { ...GS, guest: { slots: 3, approved: 2, pending: 0, open: true } } });
    renderApp('/clubs/1/schedules/31/edit');
    await waitFor(() => expect(screen.getByLabelText('게스트 인원 (명)')).toHaveValue(3));
    fireEvent.change(screen.getByLabelText('게스트 인원 (명)'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: '수정 완료' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('게스트가 이미 2명 확정됐어요.');
    expect(axios.put).not.toHaveBeenCalled();
  });

  test('내 일정: 급구로 확정된 일정은 게스트 표시와 함께 급구 안내 화면으로 연결된다', async () => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.endsWith('/api/users/me/schedules')) {
        return Promise.resolve({
          data: {
            schedules: [
              { id: 1, title: '토요 정기 운동', start_at: '2099-11-21 09:00:00', end_at: null, fee: 0, capacity: 20, attend_count: 3, my_response: 'attend', is_guest: false, club: { id: 1, name: '잠실 셔틀콕즈', sport: '배드민턴' }, venue: null },
              { id: 31, title: '토요 복식 급구', start_at: '2099-11-22 09:00:00', end_at: null, fee: 5000, capacity: 12, attend_count: 8, my_response: 'attend', is_guest: true, club: { id: 3, name: '반포 3on3', sport: '농구' }, venue: null },
            ],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
    renderApp('/my/schedules');
    const guestCard = await screen.findByRole('link', { name: /토요 복식 급구/ });
    expect(guestCard).toHaveAttribute('href', '/schedules/31/guest');
    expect(guestCard).toHaveTextContent('게스트');
    const memberCard = screen.getByRole('link', { name: /토요 정기 운동/ });
    expect(memberCard).toHaveAttribute('href', '/clubs/1');
    expect(memberCard).not.toHaveTextContent('게스트');
  });

  test('내 일정: 운영진이 게스트 확정을 취소한 일정은 취소 표시로 남고, 마이페이지의 일정 수에는 세지 않는다', async () => {
    const base = { end_at: null, fee: 0, capacity: 20, attend_count: 3, venue: null };
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.endsWith('/api/users/me/schedules')) {
        return Promise.resolve({
          data: {
            schedules: [
              { ...base, id: 1, title: '토요 정기 운동', start_at: '2099-11-21 09:00:00', my_response: 'attend', is_guest: false, guest_removed: false, club: { id: 1, name: '잠실 셔틀콕즈', sport: '배드민턴' } },
              { ...base, id: 31, title: '토요 복식 급구', start_at: '2099-11-22 09:00:00', my_response: null, is_guest: true, guest_removed: true, club: { id: 3, name: '반포 3on3', sport: '농구' } },
            ],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
    const first = renderApp('/my/schedules');
    const card = await screen.findByRole('link', { name: /토요 복식 급구.*확정 취소됨/ });
    expect(card).toHaveAttribute('href', '/schedules/31/guest');
    expect(card).toHaveTextContent('게스트 확정 취소됨');
    expect(screen.getByRole('link', { name: /토요 정기 운동/ })).not.toHaveTextContent('취소');
    first.unmount();

    renderApp('/my');
    expect(await screen.findByRole('link', { name: /토요 복식 급구/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /다가오는 내 일정/ })).toHaveTextContent('다가오는 내 일정 1');
  });
});

describe('가입 전 문의 (문의하는 사람 화면)', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const INQUIRY = {
    id: 9,
    club: { id: 1, name: '잠실 셔틀콕즈', sport: '배드민턴', venue_name: '잠실 배드민턴 체육관' },
    last_message: { id: 21, content: '초보도 되나요?', created_at: '2026-12-23 20:00:00', from: 'inquirer' },
    has_new_reply: false,
    closed: false,
    created_at: '2026-12-23 11:00:00',
  };
  const ASK = { id: 21, room_id: 9, type: 'text', content: '초보도 되나요?', created_at: '2026-12-23 20:00:00', from: 'inquirer', sender: { id: 7, nickname: '테스터', profile_image: null } };
  const REPLY = { id: 22, room_id: 9, type: 'text', content: '네, 환영해요!', created_at: '2026-12-23 20:10:00', from: 'staff', sender: { id: 1, nickname: '민수', profile_image: null } };
  let mine; // GET /api/clubs/1/inquiries/me 응답
  let conversation; // GET /api/inquiries/9/messages 응답

  const CLUB = { id: 1, name: '잠실 셔틀콕즈' };
  const mkConversation = (messages, extra = {}) => ({
    my_side: 'inquirer', inquiry: INQUIRY, messages, has_more: false, can_send: true, blocked_reason: null, ...extra,
  });

  beforeEach(() => {
    mine = { club: CLUB, is_member: false, inquiry: null, can_send: true, blocked_reason: null };
    conversation = mkConversation([ASK, REPLY]);
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(ME));
    axios.put.mockResolvedValue({ data: { has_new_reply: false } });
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.endsWith('/api/clubs/1/inquiries/me')) return Promise.resolve({ data: mine });
      if (url.includes('/api/inquiries/9/messages')) return Promise.resolve({ data: conversation });
      if (url.endsWith('/api/venues/1/clubs')) return Promise.resolve({ data: CLUBS_RESPONSE });
      return Promise.resolve({ data: [] });
    });
  });

  const type = (value) => fireEvent.change(screen.getByLabelText('문의 내용 입력'), { target: { value } });
  const submit = () => fireEvent.click(screen.getByRole('button', { name: '문의 보내기' }));

  test("동호회 카드의 '문의하기'를 누르면 문의 화면이 열리고, 첫 문의를 보낸다", async () => {
    renderApp('/venues/1');
    fireEvent.click((await screen.findAllByRole('button', { name: '문의하기' }))[0]);
    expect(await screen.findByRole('heading', { name: '잠실 셔틀콕즈 문의' })).toBeInTheDocument();
    expect(await screen.findByText('가입 전에 궁금한 점을 물어보세요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '문의 보내기' })).toBeDisabled();

    conversation = mkConversation([ASK]);
    axios.post.mockResolvedValueOnce({ data: { message: '문의를 보냈어요.', inquiry: INQUIRY, sent: ASK } });
    type('  초보도 되나요?  ');
    submit();
    // 입력창에도 같은 글이 잠깐 남아 있어서 대화 목록 안에서 찾는다
    expect(await within(screen.getByRole('list', { name: '문의 대화' })).findByText('초보도 되나요?')).toHaveClass('bg-brand-500');
    expect(axios.post).toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/inquiries', { content: '초보도 되나요?' }, AUTH);
    await waitFor(() => expect(screen.getByLabelText('문의 내용 입력')).toHaveValue(''));
  });

  test('비로그인으로 누르면 로그인 안내 후, 로그인하면 문의 화면으로 간다', async () => {
    localStorage.clear();
    renderApp('/venues/1');
    fireEvent.click((await screen.findAllByRole('button', { name: '문의하기' }))[0]);
    expect(screen.getByRole('dialog')).toHaveTextContent('운영진에게 궁금한 점을 물어보세요');
    fireEvent.click(screen.getByRole('button', { name: '로그인하러 가기' }));

    axios.post.mockResolvedValueOnce({ data: { token: FAKE_TOKEN, user: ME } });
    fireEvent.change(await screen.findByLabelText('이메일'), { target: { value: 'test@example.com' } });
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    expect(await screen.findByText('가입 전에 궁금한 점을 물어보세요')).toBeInTheDocument();
    // 로그인을 거치면 화면이 넘겨준 이름이 없으므로 서버가 준 이름을 쓴다
    expect(screen.getByRole('heading', { name: '잠실 셔틀콕즈 문의' })).toBeInTheDocument();
  });

  test('회원이 문의한 적 없이 들어오면(로그인 전에 누른 경우) 입력창 대신 동호회 채팅으로 안내한다', async () => {
    mine = { club: CLUB, is_member: true, inquiry: null, can_send: false, blocked_reason: '동호회 회원은 문의 대신 동호회 채팅을 이용해 주세요.' };
    renderApp('/clubs/1/inquiry');
    expect(await screen.findByRole('link', { name: '동호회 채팅으로 가기 ›' })).toHaveAttribute('href', '/clubs/1/chat');
    expect(screen.queryByText('가입 전에 궁금한 점을 물어보세요')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('문의 내용 입력')).not.toBeInTheDocument();
  });

  test('답변 없이 보낼 수 있는 개수를 다 쓰면 입력창이 닫히고, 답변이 오면 다시 열린다', async () => {
    const WAIT = '운영진의 답변을 기다려 주세요. 답변이 오면 이어서 보낼 수 있어요.';
    const fifth = { ...ASK, id: 25, content: '다섯 번째 질문' };
    mine = { club: CLUB, is_member: false, inquiry: INQUIRY, can_send: true, blocked_reason: null };
    conversation = mkConversation([ASK]);
    renderApp('/clubs/1/inquiry');
    await screen.findByText('초보도 되나요?');

    conversation = mkConversation([ASK, fifth], { can_send: false, blocked_reason: WAIT });
    axios.post.mockResolvedValueOnce({ data: { sent: fifth } });
    type('다섯 번째 질문');
    submit();
    expect(await screen.findByText(WAIT)).toBeInTheDocument();
    expect(screen.queryByLabelText('문의 내용 입력')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '동호회 채팅으로 가기 ›' })).not.toBeInTheDocument();

    conversation = mkConversation([ASK, fifth, { ...REPLY, id: 26 }]);
    fireEvent(document, new Event('visibilitychange'));
    expect(await screen.findByText('네, 환영해요!')).toBeInTheDocument();
    expect(screen.getByLabelText('문의 내용 입력')).toHaveValue('');
    expect(screen.queryByText(WAIT)).not.toBeInTheDocument();
  });

  test("'이전 대화 더보기'를 누르면 더 오래된 대화를 위에 붙인다", async () => {
    mine = { club: CLUB, is_member: false, inquiry: INQUIRY, can_send: true, blocked_reason: null };
    const base = axios.get.getMockImplementation();
    axios.get.mockImplementation((url) => {
      if (url.includes('before=22')) return Promise.resolve({ data: mkConversation([ASK]) });
      if (url.includes('/api/inquiries/9/messages')) return Promise.resolve({ data: mkConversation([REPLY], { has_more: true }) });
      return base(url);
    });
    renderApp('/clubs/1/inquiry');
    await screen.findByText('네, 환영해요!');
    fireEvent.click(screen.getByRole('button', { name: '이전 대화 더보기' }));
    expect(await screen.findByText('초보도 되나요?')).toBeInTheDocument();
    const rows = within(screen.getByRole('list', { name: '문의 대화' })).getAllByRole('listitem').map((li) => li.textContent);
    expect(rows.findIndex((t) => t.includes('초보도 되나요?'))).toBeLessThan(rows.findIndex((t) => t.includes('네, 환영해요!')));
    expect(screen.queryByRole('button', { name: '이전 대화 더보기' })).not.toBeInTheDocument();
  });

  test("보낸 문의가 없으면 '내 문의'에 안내를, 로그인이 만료됐으면 로그인 화면을 보여 준다", async () => {
    const base = axios.get.getMockImplementation();
    axios.get.mockImplementation((url) => (url.endsWith('/api/me/inquiries') ? Promise.resolve({ data: { new_reply_count: 0, inquiries: [] } }) : base(url)));
    renderApp('/my/inquiries');
    expect(await screen.findByText('아직 보낸 문의가 없어요.')).toBeInTheDocument();
    cleanup();

    axios.get.mockImplementation((url) => (url.endsWith('/api/me/inquiries') ? Promise.reject({ response: { status: 401, data: {} } }) : base(url)));
    renderApp('/my/inquiries');
    expect(await screen.findByLabelText('비밀번호')).toBeInTheDocument();
  });

  test('보낸 문의가 있으면 대화를 이어서 보여 주고, 새 답변을 읽음으로 표시한다', async () => {
    mine = { club: CLUB, is_member: false, inquiry: INQUIRY, can_send: true, blocked_reason: null };
    conversation = mkConversation([ASK, REPLY], { inquiry: { ...INQUIRY, has_new_reply: true } });
    renderApp('/clubs/1/inquiry');
    const reply = await screen.findByText('네, 환영해요!');
    expect(reply).toHaveClass('bg-gray-100');
    expect(reply.closest('li')).toHaveTextContent('민수');
    expect(screen.getByText('초보도 되나요?').closest('li')).toHaveClass('justify-end');
    expect(axios.put).toHaveBeenCalledWith('http://localhost:5001/api/inquiries/9/read', { last_message_id: 22 }, AUTH);

    const again = { ...ASK, id: 23, content: '감사합니다' };
    conversation = mkConversation([ASK, REPLY, again]);
    axios.post.mockResolvedValueOnce({ data: { sent: again } });
    type('감사합니다');
    submit();
    expect(await within(screen.getByRole('list', { name: '문의 대화' })).findByText('감사합니다')).toBeInTheDocument();
    expect(axios.post).toHaveBeenCalledWith('http://localhost:5001/api/inquiries/9/messages', { content: '감사합니다' }, AUTH);
  });

  test('화면을 보고 있는 동안 새 답변을 다시 확인한다', async () => {
    mine = { club: CLUB, is_member: false, inquiry: INQUIRY, can_send: true, blocked_reason: null };
    conversation = mkConversation([ASK]);
    renderApp('/clubs/1/inquiry');
    await screen.findByText('초보도 되나요?');
    expect(screen.queryByText('네, 환영해요!')).not.toBeInTheDocument();
    conversation = mkConversation([ASK, REPLY]);
    fireEvent(document, new Event('visibilitychange')); // 다른 탭에 갔다가 돌아온 순간
    expect(await screen.findByText('네, 환영해요!')).toBeInTheDocument();
    expect(screen.getAllByText('초보도 되나요?')).toHaveLength(1);
  });

  test('보낼 수 없으면 이유를 보여 주고 입력창을 숨긴다 (회원이 됐으면 채팅으로 안내)', async () => {
    mine = { club: CLUB, is_member: true, inquiry: INQUIRY, can_send: false, blocked_reason: '동호회 회원은 문의 대신 동호회 채팅을 이용해 주세요.' };
    conversation = mkConversation([ASK, REPLY], { inquiry: { ...INQUIRY, closed: true }, can_send: false, blocked_reason: mine.blocked_reason });
    renderApp('/clubs/1/inquiry');
    expect(await screen.findByText(/문의 대신 동호회 채팅/)).toBeInTheDocument();
    expect(screen.queryByLabelText('문의 내용 입력')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '동호회 채팅으로 가기 ›' })).toHaveAttribute('href', '/clubs/1/chat');
  });

  test('전송에 실패하면 쓰던 글을 남기고 안내하며, 409면 이유를 보여 준다', async () => {
    renderApp('/clubs/1/inquiry');
    await screen.findByText('가입 전에 궁금한 점을 물어보세요');
    axios.post.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    type('초보도 되나요?');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('문의를 보내지 못했어요.');
    expect(screen.getByLabelText('문의 내용 입력')).toHaveValue('초보도 되나요?');

    axios.post.mockRejectedValueOnce({ response: { status: 409, data: { error: '새 문의는 하루에 동호회 10곳까지 보낼 수 있어요.' } } });
    submit();
    expect(await screen.findByText(/하루에 동호회 10곳까지/)).toBeInTheDocument();
  });

  test('없는 동호회면 안내를 보여 준다', async () => {
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      return Promise.reject({ response: { status: 404, data: { error: '동호회를 찾을 수 없습니다.' } } });
    });
    renderApp('/clubs/1/inquiry');
    expect(await screen.findByText('동호회를 찾을 수 없습니다.')).toBeInTheDocument();
    expect(screen.queryByLabelText('문의 내용 입력')).not.toBeInTheDocument();
  });

  test("마이페이지 '내 문의'에 새 답변 수가 보이고, 목록에서 대화로 들어간다", async () => {
    const answered = { ...INQUIRY, has_new_reply: true, last_message: { id: 22, content: '네, 환영해요!', created_at: '2020-12-23 20:10:00', from: 'staff' } };
    const waiting = { ...INQUIRY, id: 10, club: { ...INQUIRY.club, id: 4, name: '반포 3on3' }, last_message: { ...INQUIRY.last_message, content: '주차 되나요?' } };
    mine = { club: CLUB, is_member: false, inquiry: INQUIRY, can_send: true, blocked_reason: null };
    const base = axios.get.getMockImplementation();
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/me/inquiries')) return Promise.resolve({ data: { new_reply_count: 1, inquiries: [answered, waiting] } });
      return base(url);
    });
    renderApp('/my');
    expect(await screen.findByText('새 답변 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: /내 문의/ }));

    const list = await screen.findByRole('list', { name: '내 문의' });
    const rows = within(list).getAllByRole('link');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('새 답변');
    expect(rows[0]).toHaveTextContent('2020. 12. 23.');
    expect(rows[1]).toHaveTextContent('나: 주차 되나요?');
    expect(rows[1]).not.toHaveTextContent('새 답변');
    fireEvent.click(rows[0]);
    expect(await screen.findByText('초보도 되나요?')).toBeInTheDocument();
  });
});

describe('가입 전 문의 (운영진 화면)', () => {
  const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };
  const WAITING = {
    id: 9,
    inquirer: { id: 21, nickname: '동현', profile_image: null },
    member_status: null,
    last_message: { id: 31, content: '초보도 되나요?', created_at: '2026-12-23 20:00:00', from: 'inquirer' },
    needs_reply: true,
    closed: false,
    created_at: '2026-12-23 11:00:00',
  };
  const APPLICANT = { ...WAITING, id: 10, inquirer: { id: 22, nickname: '지영', profile_image: null }, member_status: 'pending', needs_reply: false,
    last_message: { id: 28, content: '곧 승인할게요', created_at: '2026-12-22 20:00:00', from: 'staff' } };
  const JOINED = { ...APPLICANT, id: 11, inquirer: { id: 23, nickname: '하늘', profile_image: null }, member_status: 'approved', closed: true };
  const msg = (id, from, sender, content) => ({ id, room_id: 9, type: 'text', content, created_at: `2026-12-23 20:${id}:00`, from, sender: { profile_image: null, ...sender } });
  const ASK = msg(31, 'inquirer', { id: 21, nickname: '동현' }, '초보도 되나요?');
  const OTHER_STAFF = msg(32, 'staff', { id: 3, nickname: '현우' }, '네, 환영해요!');
  const MINE = msg(33, 'staff', { id: ME.id, nickname: ME.nickname }, '토요일에 구경 오세요');
  const MEMBERS = {
    club: { id: 1, name: '잠실 셔틀콕즈', venue_id: 1, venue_name: '잠실 배드민턴 체육관', sport: '배드민턴', max_members: 30, member_count: 0 },
    my_role: 'member', my_role_label: '부회장', my_custom_role: { id: 11, name: '부회장' }, is_president: false,
    permissions: { manage_schedules: true, manage_members: true, manage_club: false }, can_access_manage: true, pending: [], members: [],
  };
  let inbox; // GET /api/clubs/1/inquiries 응답
  let members; // GET /api/clubs/1/members 응답
  let conversation; // GET /api/inquiries/9/messages 응답

  const mkConversation = (messages, extra = {}) => ({
    my_side: 'staff', inquiry: { ...WAITING, club: { id: 1, name: '잠실 셔틀콕즈' } }, messages, has_more: false, can_send: true, blocked_reason: null, ...extra,
  });

  beforeEach(() => {
    inbox = { needs_reply_count: 1, inquiries: [WAITING, APPLICANT, JOINED] };
    members = MEMBERS;
    conversation = mkConversation([ASK]);
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(ME));
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.endsWith('/api/clubs/1/members')) return Promise.resolve({ data: members });
      if (url.endsWith('/api/clubs/1/inquiries')) return Promise.resolve({ data: inbox });
      if (url.endsWith('/api/clubs/1/inquiries/me')) return Promise.resolve({ data: { club: { id: 1, name: '잠실 셔틀콕즈' }, is_member: false, inquiry: null, can_send: true, blocked_reason: null } });
      if (url.includes('/api/inquiries/9/messages')) return Promise.resolve({ data: conversation });
      return Promise.resolve({ data: [] });
    });
  });

  test("동호회 관리의 '받은 문의'에 답변 필요 수가 보이고, 목록에서 답변 화면으로 들어간다", async () => {
    renderApp('/clubs/1/manage');
    expect(await screen.findByText('답변 필요 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: /받은 문의/ }));

    const rows = within(await screen.findByRole('list', { name: '받은 문의' })).getAllByRole('link');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('동현');
    expect(rows[0]).toHaveTextContent('답변 필요');
    expect(rows[1]).toHaveTextContent('가입 대기');
    expect(rows[1]).toHaveTextContent('운영진: 곧 승인할게요');
    expect(rows[1]).not.toHaveTextContent('답변 필요');
    expect(rows[2]).toHaveTextContent('회원이 됨');

    fireEvent.click(rows[0]);
    expect(await screen.findByRole('heading', { name: '동현님의 문의' })).toBeInTheDocument();
    expect(await screen.findByText('초보도 되나요?')).toHaveClass('bg-gray-100');
  });

  test("회원 관리 권한이 없는 운영진에게는 '받은 문의'가 없다", async () => {
    members = { ...MEMBERS, permissions: { manage_schedules: true, manage_members: false, manage_club: false } };
    renderApp('/clubs/1/manage');
    expect(await screen.findByText('기존 회원 목록')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /받은 문의/ })).not.toBeInTheDocument();
    expect(axios.get).not.toHaveBeenCalledWith('http://localhost:5001/api/clubs/1/inquiries', expect.anything());
  });

  test('답변을 보낸다. 운영진 쪽 글은 오른쪽이고, 다른 운영진의 답변에는 이름이 붙는다', async () => {
    conversation = mkConversation([ASK, OTHER_STAFF]);
    renderApp('/inquiries/9');
    const list = await screen.findByRole('list', { name: '문의 대화' });
    expect(await within(list).findByText('네, 환영해요!')).toHaveClass('bg-brand-500');
    expect(within(list).getByText('현우')).toBeInTheDocument();
    expect(screen.queryByText(/가입 신청도 하고/)).not.toBeInTheDocument();

    conversation = mkConversation([ASK, OTHER_STAFF, MINE]);
    axios.post.mockResolvedValueOnce({ data: { sent: MINE } });
    fireEvent.change(screen.getByLabelText('답변 입력'), { target: { value: '토요일에 구경 오세요' } });
    fireEvent.click(screen.getByRole('button', { name: '답변 보내기' }));
    expect(await within(list).findByText('토요일에 구경 오세요')).toHaveClass('bg-brand-500');
    expect(axios.post).toHaveBeenCalledWith('http://localhost:5001/api/inquiries/9/messages', { content: '토요일에 구경 오세요' }, AUTH);
    expect(within(list).queryByText(ME.nickname)).not.toBeInTheDocument();
    // 읽음 표시는 문의한 사람만 한다
    expect(axios.put).not.toHaveBeenCalled();
  });

  test('가입 대기 중인 사람이면 가입 신청으로 가는 안내, 회원이 됐으면 입력창 대신 채팅 안내', async () => {
    conversation = mkConversation([ASK], { inquiry: { ...APPLICANT, id: 9, club: { id: 1, name: '잠실 셔틀콕즈' } } });
    renderApp('/inquiries/9');
    expect(await screen.findByRole('link', { name: '가입 신청 보기 ›' })).toHaveAttribute('href', '/clubs/1/manage');
    expect(screen.getByLabelText('답변 입력')).toBeInTheDocument();
    cleanup();

    conversation = mkConversation([ASK], {
      inquiry: { ...JOINED, id: 9, club: { id: 1, name: '잠실 셔틀콕즈' } }, can_send: false, blocked_reason: '문의한 분이 동호회 회원이 되어 문의가 끝났어요.',
    });
    renderApp('/inquiries/9');
    expect(await screen.findByText(/문의가 끝났어요/)).toBeInTheDocument();
    expect(screen.queryByLabelText('답변 입력')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '동호회 채팅으로 가기 ›' })).toHaveAttribute('href', '/clubs/1/chat');
  });

  test('대화를 보는 중에 권한이 없어지거나 동호회가 폐쇄되면 대화를 닫고 안내한다', async () => {
    renderApp('/inquiries/9');
    await screen.findByText('초보도 되나요?');
    const base = axios.get.getMockImplementation();
    axios.get.mockImplementation((url) =>
      url.includes('/api/inquiries/9/messages') ? Promise.reject({ response: { status: 404, data: { error: '문의를 찾을 수 없습니다.' } } }) : base(url)
    );
    fireEvent(document, new Event('visibilitychange'));
    expect(await screen.findByText('문의를 찾을 수 없습니다.')).toBeInTheDocument();
    expect(screen.queryByText('초보도 되나요?')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('답변 입력')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '내 모임으로' })).toHaveAttribute('href', '/my-clubs');
  });

  test('내가 보낸 문의를 답변 화면 주소로 열면 내 문의 화면으로 간다', async () => {
    conversation = mkConversation([ASK], { my_side: 'inquirer' });
    renderApp('/inquiries/9');
    expect(await screen.findByLabelText('문의 내용 입력')).toBeInTheDocument();
    expect(screen.queryByLabelText('답변 입력')).not.toBeInTheDocument();
  });

  test('받은 문의가 없거나 권한이 없으면 안내를 보여 준다', async () => {
    inbox = { needs_reply_count: 0, inquiries: [] };
    renderApp('/clubs/1/inquiries');
    expect(await screen.findByText('아직 받은 문의가 없어요.')).toBeInTheDocument();
    cleanup();

    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      return Promise.reject({ response: { status: 403, data: { error: '회장 또는 회원 관리 권한이 있는 운영진만 이용할 수 있습니다.' } } });
    });
    renderApp('/clubs/1/inquiries');
    expect(await screen.findByText(/회원 관리 권한이 있는 운영진만/)).toBeInTheDocument();
  });

  test('내 모임의 관리 버튼 숫자는 가입 대기와 답변할 문의를 더한 수다', async () => {
    const club = { id: 1, name: '잠실 셔틀콕즈', venue: { id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴', status: 'approved' }, member_count: 4, max_members: 30,
      my_role: 'admin', my_role_label: '회장', my_custom_role: null, my_status: 'approved', can_manage: true, pending_count: 2, inquiry_count: 1 };
    const base = axios.get.getMockImplementation();
    axios.get.mockImplementation((url) => (url.endsWith('/api/me/clubs') ? Promise.resolve({ data: { clubs: [club] } }) : base(url)));
    renderApp('/my-clubs');
    const link = await screen.findByRole('link', { name: '잠실 셔틀콕즈 회원 관리, 가입 대기 2명, 답변할 문의 1개' });
    expect(link).toHaveTextContent('3');
  });
});

describe('참석 통계 (운영진 화면)', () => {
  const MANAGE = {
    club: { id: 1, name: '잠실 셔틀콕즈', venue_id: 1, venue_name: '잠실 배드민턴 체육관', sport: '배드민턴', max_members: 30, member_count: 0 },
    my_role: 'member', my_role_label: '총무', my_custom_role: { id: 12, name: '총무' }, is_president: false,
    permissions: { manage_schedules: true, manage_members: false, manage_club: false }, can_access_manage: true, pending: [], members: [],
  };
  const row = (user_id, nickname, extra) => ({
    user_id, nickname, profile_image: null, role: 'member', custom_role_name: null, role_label: '회원', joined_at: '2026-09-01 10:00:00',
    schedule_count: 4, attend: 0, absent: 0, maybe: 0, no_response: 0, attendance_rate: 0, last_attended_at: null, ...extra,
  });
  const MONTH = {
    club: { id: 1, name: '잠실 셔틀콕즈' }, days: 30, schedule_count: 4,
    members: [
      row(1, '민수', { role: 'admin', role_label: '회장', attend: 3, no_response: 1, attendance_rate: 75, last_attended_at: '2026-12-03 19:00:00' }),
      row(6, '유나', { absent: 4 }),
      row(9, '새친구', { schedule_count: 0, attendance_rate: null }),
    ],
  };
  const past = (id, title, start_at, extra) => ({
    id, title, start_at, capacity: null, venue_name: '잠실 배드민턴 체육관', attend: 0, guests: 0, total: 0, maybe: 0, absent: 0, no_response: 0, ...extra,
  });
  const SCHEDULES = {
    club: { id: 1, name: '잠실 셔틀콕즈' }, days: 30, schedule_count: 2, avg_attendance: 6.5,
    schedules: [
      past(31, '정기 운동', '2026-12-20 19:00:00', { capacity: 16, attend: 10, guests: 2, total: 12, absent: 3, no_response: 4 }),
      past(30, '번개 게임', '2026-12-17 20:30:00', { attend: 1, total: 1 }),
    ],
  };
  let manage; // GET /api/clubs/1/members 응답
  let byDays; // GET /api/clubs/1/attendance 응답 (기간별)

  beforeEach(() => {
    manage = MANAGE;
    byDays = { 30: MONTH, 90: { ...MONTH, days: 90, schedule_count: 11, members: [row(6, '유나', { schedule_count: 11, attend: 5, attendance_rate: 45 })] } };
    localStorage.setItem('wtp.token', FAKE_TOKEN);
    localStorage.setItem('wtp.user', JSON.stringify(ME));
    axios.get.mockImplementation((url, config) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      if (url.endsWith('/api/clubs/1/members')) return Promise.resolve({ data: manage });
      if (url.endsWith('/api/clubs/1/attendance')) return Promise.resolve({ data: byDays[config.params.days] });
      if (url.endsWith('/api/clubs/1/attendance/schedules')) return Promise.resolve({ data: { ...SCHEDULES, days: config.params.days } });
      return Promise.resolve({ data: [] });
    });
  });

  test("동호회 관리의 '참석 통계'로 들어가면 회원별 참석 횟수가 보이고, 기간을 바꿀 수 있다", async () => {
    renderApp('/clubs/1/manage');
    fireEvent.click(await screen.findByRole('link', { name: '참석 통계' }));

    const rows = within(await screen.findByRole('list', { name: '회원별 참석' })).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('민수');
    expect(rows[0]).toHaveTextContent('회장');
    expect(rows[0]).toHaveTextContent('75%');
    expect(rows[0]).toHaveTextContent('4번 중 3번');
    expect(rows[0]).toHaveTextContent('응답 없음 1번');
    expect(rows[1]).toHaveTextContent('0%');
    expect(rows[1]).toHaveTextContent('참석한 일정 없음');
    expect(rows[2]).toHaveTextContent('가입한 뒤 열린 일정이 없어요');
    expect(rows[2]).not.toHaveTextContent('%');
    expect(screen.getByRole('button', { name: '최근 30일' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: '최근 90일' }));
    expect(await screen.findByText('11번 중 5번')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최근 90일' })).toHaveAttribute('aria-pressed', 'true');
    expect(axios.get).toHaveBeenLastCalledWith('http://localhost:5001/api/clubs/1/attendance', {
      params: { days: 90 }, headers: { Authorization: `Bearer ${FAKE_TOKEN}` },
    });
  });

  test("'일정별'을 누르면 지난 일정마다 참석 인원과 평균이 보이고, 고른 기간은 그대로다", async () => {
    renderApp('/clubs/1/attendance');
    await screen.findByRole('list', { name: '회원별 참석' });
    fireEvent.click(screen.getByRole('button', { name: '최근 90일' }));
    await screen.findByText('11번 중 5번');
    fireEvent.click(screen.getByRole('button', { name: '일정별' }));

    const rows = within(await screen.findByRole('list', { name: '일정별 참석' })).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('정기 운동');
    expect(rows[0]).toHaveTextContent('12월 20일 (일) 19:00 · 잠실 배드민턴 체육관');
    expect(rows[0]).toHaveTextContent('12명');
    expect(rows[0]).toHaveTextContent('정원 16명');
    expect(rows[0]).toHaveTextContent('회원 10명 · 게스트 2명 · 불참 3명 · 응답 없음 4명');
    expect(rows[1]).not.toHaveTextContent('정원');
    expect(rows[1]).not.toHaveTextContent('게스트');
    expect(screen.getByText('6.5명')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '회원별 참석' })).not.toBeInTheDocument();
    expect(axios.get).toHaveBeenLastCalledWith('http://localhost:5001/api/clubs/1/attendance/schedules', {
      params: { days: 90 }, headers: { Authorization: `Bearer ${FAKE_TOKEN}` },
    });

    fireEvent.click(screen.getByRole('button', { name: '회원별' }));
    expect(await screen.findByText('11번 중 5번')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '일정별 참석' })).not.toBeInTheDocument();
  });

  test("동호회 정보 관리 권한만 있는 운영진에게는 '참석 통계'가 없다", async () => {
    manage = { ...MANAGE, permissions: { manage_schedules: false, manage_members: false, manage_club: true } };
    renderApp('/clubs/1/manage');
    expect(await screen.findByText('기존 회원 목록')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '참석 통계' })).not.toBeInTheDocument();
  });

  test('기간 안에 열린 일정이 없거나 권한이 없으면 안내를 보여 준다', async () => {
    byDays = { 30: { ...MONTH, schedule_count: 0 } };
    renderApp('/clubs/1/attendance');
    expect(await screen.findByText('최근 30일 동안 열린 일정이 없어요.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '회원별 참석' })).not.toBeInTheDocument();
    cleanup();

    axios.get.mockImplementation((url) => {
      if (url.endsWith('/api/auth/me')) return Promise.resolve({ data: { user: ME } });
      return Promise.reject({ response: { status: 403, data: { error: '회장 또는 일정·회원 관리 권한이 있는 운영진만 이용할 수 있습니다.' } } });
    });
    renderApp('/clubs/1/attendance');
    expect(await screen.findByText(/회원 관리 권한이 있는 운영진만/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '내 모임으로' })).toHaveAttribute('href', '/my-clubs');
  });
});
