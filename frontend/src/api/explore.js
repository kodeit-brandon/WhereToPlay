import axios from 'axios';
import { getToken } from '../auth/tokenStorage';

const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';

/**
 * 승인된 장소 + 장소별 동호회 목록 검색
 * sport: 종목(없으면 전체), q: 장소명·주소·동호회명 검색어,
 * bounds: 지도 영역 'swLat,swLng,neLat,neLng' (주면 그 안의 장소만 받는다)
 * 로그인 상태면 토큰을 보내 각 동호회의 내 가입 상태(my_status)도 받는다.
 * 돌려주는 값: { venues, truncated } — truncated 면 서버가 개수 한도에서 잘랐다는 뜻.
 */
export async function searchVenues({ sport, q, bounds } = {}) {
  const params = new URLSearchParams();
  if (sport) params.set('sport', sport);
  if (q) params.set('q', q);
  if (bounds) params.set('bounds', bounds);
  const token = getToken();
  const qs = params.toString();
  const res = await axios.get(`${API_BASE}/api/venues${qs ? `?${qs}` : ''}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return { venues: res.data, truncated: res.headers?.['x-venues-truncated'] === '1' };
}
