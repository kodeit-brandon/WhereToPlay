/**
 * 공개 저장소에 비밀 값이 다시 올라가지 않도록 막는 테스트
 * - .env.example 은 git에 올라가므로 키 값은 항상 비어 있어야 한다
 * - index.html 의 카카오맵 SDK 주소는 환경 변수 자리표시자만 써야 한다
 */
const fs = require('fs');
const path = require('path');

const FRONTEND_DIR = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(FRONTEND_DIR, rel), 'utf8');

// 주석(#)과 빈 줄을 뺀 KEY=VALUE 목록
function parseEnv(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const i = line.indexOf('=');
      return { key: line.slice(0, i).trim(), value: line.slice(i + 1).trim() };
    });
}

describe('.env.example', () => {
  const text = read('.env.example');
  const entries = parseEnv(text);

  test('카카오맵 키 항목은 있지만 값은 비어 있다', () => {
    const kakao = entries.find((e) => e.key === 'REACT_APP_KAKAO_MAP_KEY');
    expect(kakao).toBeDefined();
    expect(kakao.value).toBe('');
  });

  test('주석을 포함해 키처럼 보이는 32자리 16진수 값이 없다', () => {
    expect(text).not.toMatch(/\b[0-9a-f]{32}\b/i);
  });
});

describe('public/index.html', () => {
  test('카카오맵 SDK 앱 키는 환경 변수 자리표시자로만 넣는다', () => {
    const html = read('public/index.html');
    const appkeys = [...html.matchAll(/appkey=([^&"'\s]*)/g)].map((m) => m[1]);
    expect(appkeys.length).toBeGreaterThan(0);
    appkeys.forEach((v) => expect(v).toBe('%REACT_APP_KAKAO_MAP_KEY%'));
  });
});
