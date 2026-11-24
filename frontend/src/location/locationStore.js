import { useSyncExternalStore } from 'react';

/**
 * 사용자가 고른 동네(위치) 전역 상태.
 * - { label: '송파구 잠실동', lat, lng, source: 'default' | 'gps' | 'search' }
 * - localStorage('wtp.location')에 저장해서 새로고침해도 유지한다.
 * - Provider 없이 어디서든 useUserLocation() 으로 읽고 setUserLocation() 으로 바꾼다
 *   (모듈 저장소 + useSyncExternalStore). 다른 탭에서 바꿔도 storage 이벤트로 따라간다.
 * - 저장된 위치가 없으면 기본값(잠실)을 보여 준다. 위치 권한 팝업은 사용자가
 *   '현재 위치로 설정'을 눌렀을 때만 뜨도록 자동 조회는 하지 않는다.
 */
export const LOCATION_KEY = 'wtp.location';
export const DEFAULT_LOCATION = Object.freeze({ label: '송파구 잠실동', lat: 37.5133, lng: 127.1001, source: 'default' });

const isValid = (v) =>
  v && typeof v.label === 'string' && v.label.trim() && Number.isFinite(v.lat) && Number.isFinite(v.lng);

function readStored() {
  try {
    const raw = localStorage.getItem(LOCATION_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return isValid(v) ? { label: v.label, lat: v.lat, lng: v.lng, source: v.source || 'search' } : null;
  } catch {
    return null;
  }
}

let current = null; // 처음 읽을 때 localStorage 에서 불러온다
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export function getUserLocation() {
  if (!current) current = readStored() || DEFAULT_LOCATION;
  return current;
}

/** 위치 저장 (label, lat, lng 필수). 저장된 값을 돌려준다. */
export function setUserLocation({ label, lat, lng, source = 'search' }) {
  const next = { label: String(label).trim(), lat: Number(lat), lng: Number(lng), source };
  if (!isValid(next)) throw new Error('잘못된 위치 정보예요.');
  current = next;
  try {
    localStorage.setItem(LOCATION_KEY, JSON.stringify(next));
  } catch {
    // 저장소를 쓸 수 없어도(사생활 보호 모드 등) 이번 세션에서는 유지
  }
  emit();
  return next;
}

/** 테스트용: 메모리 캐시를 비워 localStorage 를 다시 읽게 한다 */
export function resetUserLocation() {
  current = null;
  emit();
}

function subscribe(listener) {
  listeners.add(listener);
  const onStorage = (e) => {
    if (e.key !== LOCATION_KEY) return;
    current = null;
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** 현재 설정된 동네: { label, lat, lng, source } */
export function useUserLocation() {
  return useSyncExternalStore(subscribe, getUserLocation, getUserLocation);
}
