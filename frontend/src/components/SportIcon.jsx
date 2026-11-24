import { createElement } from 'react';

/**
 * 종목 라인 아이콘 — lucide 규격(24x24, stroke 1.8, round cap/join)에 맞춘 커스텀 SVG.
 * 아이콘은 [태그, 속성] 데이터로 정의해서
 *  - React 컴포넌트(<SportIcon name="배드민턴" />)와
 *  - HTML 문자열(sportIconMarkup, 카카오맵 CustomOverlay 핀처럼 React 밖에서 그릴 때)
 * 양쪽에서 같은 모양을 쓴다. 색은 currentColor 라서 text-* 클래스로 정한다.
 * 등록되지 않은 종목(관리자가 새로 추가한 종목 등)은 기본 Activity 라인 아이콘으로 표시된다.
 */

const c = (cx, cy, r) => ['circle', { cx, cy, r }];
const p = (d) => ['path', { d }];

const ICONS = {
  // 셔틀콕: 코르크 + 깃털 + 테두리
  배드민턴: [
    p('M9 17h6'),
    p('M9 17a3 3 0 0 0 6 0'),
    p('M9 17 5.5 4.5'),
    p('M15 17l3.5-12.5'),
    p('M10.6 17 9.6 4.2'),
    p('M13.4 17l1-12.8'),
    p('M5.5 4.5c4.2-.9 8.8-.9 13 0'),
    p('M7.2 10.5h9.6'),
  ],
  // 풋살: 골대(그물) + 작은 공 — 축구공 아이콘과 겹치지 않게 골대로 구분
  풋살: [
    p('M2.5 19V5h19v14'),
    p('M2.5 5l3 3h13l3-3'),
    p('M5.5 8v11'),
    p('M18.5 8v11'),
    p('M5.5 12.5h13'),
    p('M9.5 8v4.5'),
    p('M14.5 8v4.5'),
    c(12, 17, 2),
  ],
  // 축구: 오각형 패턴 축구공
  축구: [
    c(12, 12, 9),
    p('M12 8.6l3.2 2.3-1.2 3.8h-4l-1.2-3.8z'),
    p('M12 8.6V3'),
    p('M15.2 10.9l5.2-1.7'),
    p('M8.8 10.9 3.6 9.2'),
    p('M14 14.7l3.3 4.5'),
    p('M10 14.7l-3.3 4.5'),
  ],
  // 농구: 십자 라인 + 양옆 곡선
  농구: [
    c(12, 12, 9),
    p('M12 3v18'),
    p('M3 12h18'),
    p('M5.6 5.6c2.3 1.7 3.6 3.9 3.6 6.4s-1.3 4.7-3.6 6.4'),
    p('M18.4 5.6c-2.3 1.7-3.6 3.9-3.6 6.4s1.3 4.7 3.6 6.4'),
  ],
  // 테니스: 공 + 안쪽으로 휜 솔기 두 줄
  테니스: [c(12, 12, 9), p('M5.2 6.2c3.2 3.2 3.2 8.4 0 11.6'), p('M18.8 6.2c-3.2 3.2-3.2 8.4 0 11.6')],
  // 배구: lucide Volleyball
  배구: [
    p('M11.1 7.1a16.55 16.55 0 0 1 10.9 4'),
    p('M12 12a12.6 12.6 0 0 1-8.7 5'),
    p('M16.8 13.6a16.55 16.55 0 0 1-9 7.5'),
    p('M20.7 17a12.8 12.8 0 0 0-8.7-5 13.3 13.3 0 0 1 0-10'),
    p('M6.3 3.8a16.55 16.55 0 0 0 1.9 11.5'),
    c(12, 12, 10),
  ],
  // 야구: 공 + 솔기 + 실밥
  야구: [
    c(12, 12, 9),
    p('M7.5 4.6c1.6 2 2.4 4.5 2.4 7.4s-.8 5.4-2.4 7.4'),
    p('M16.5 4.6c-1.6 2-2.4 4.5-2.4 7.4s.8 5.4 2.4 7.4'),
    p('M7.3 7.6h2'),
    p('M8.2 10.4h2'),
    p('M8.2 13.6h2'),
    p('M7.3 16.4h2'),
    p('M14.7 7.6h2'),
    p('M13.8 10.4h2'),
    p('M13.8 13.6h2'),
    p('M14.7 16.4h2'),
  ],
  // 탁구: 라켓(헤드 + 캡슐 손잡이, 왼쪽 아래로) + 공 — 돋보기 아이콘과 반대 방향으로 그려 구분
  탁구: [c(14.5, 9.5, 6.5), p('M10.6 14.8 6 19.4a1.05 1.05 0 0 1-1.5-1.5l4.6-4.6'), c(5, 5, 2)],
  // 달리기: 달리는 사람
  달리기: [
    c(15.5, 4.2, 1.8),
    p('M13.6 7.6 11 13'),
    p('M13.6 7.6l2.8 2.6 3.1-.4'),
    p('M13.6 7.6 9.4 8.2l-2 2.6'),
    p('M11 13l3.6 2.6-1 5.2'),
    p('M11 13l-2 4.1-4.5 1.1'),
  ],
  // 클라이밍: lucide Mountain
  클라이밍: [p('m8 3 4 8 5-5 5 15H2L8 3z')],
};

// 등록되지 않은 종목: lucide Activity
const FALLBACK = [
  p('M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2'),
];

/**
 * 종목별 톤: 파스텔 배경(bg) + 같은 계열의 진한 선 색(fg).
 * Tailwind 가 클래스를 찾을 수 있도록 문자열을 그대로 적어 둔다.
 */
const TONES = {
  배드민턴: { bg: 'bg-sky-50', fg: 'text-sky-600' },
  풋살: { bg: 'bg-emerald-50', fg: 'text-emerald-600' },
  축구: { bg: 'bg-green-50', fg: 'text-green-700' },
  농구: { bg: 'bg-orange-50', fg: 'text-orange-600' },
  테니스: { bg: 'bg-lime-50', fg: 'text-lime-700' },
  배구: { bg: 'bg-yellow-50', fg: 'text-yellow-600' },
  야구: { bg: 'bg-red-50', fg: 'text-red-500' },
  탁구: { bg: 'bg-rose-50', fg: 'text-rose-500' },
  달리기: { bg: 'bg-violet-50', fg: 'text-violet-600' },
  클라이밍: { bg: 'bg-stone-100', fg: 'text-stone-600' },
};
// 새 종목은 이름으로 고른 색을 써서 매번 같은 색이 나오게 한다
const EXTRA_TONES = [
  { bg: 'bg-indigo-50', fg: 'text-indigo-500' },
  { bg: 'bg-teal-50', fg: 'text-teal-600' },
  { bg: 'bg-fuchsia-50', fg: 'text-fuchsia-500' },
  { bg: 'bg-cyan-50', fg: 'text-cyan-600' },
  { bg: 'bg-amber-50', fg: 'text-amber-600' },
];

/** 종목 → { bg, fg } (파스텔 배경 + 진한 선 색) */
export function sportTone(name) {
  if (TONES[name]) return TONES[name];
  const s = String(name || '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return EXTRA_TONES[h % EXTRA_TONES.length];
}

/** 전용 아이콘이 있는 종목인지 */
export const hasSportIcon = (name) => Boolean(ICONS[name]);

const SVG_ATTRS = {
  xmlns: 'http://www.w3.org/2000/svg',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

/** <SportIcon name="배드민턴" className="w-5 h-5 text-sky-600" /> */
export default function SportIcon({ name, className = 'w-5 h-5', strokeWidth = 1.8, title, ...rest }) {
  const nodes = ICONS[name] || FALLBACK;
  return (
    <svg
      {...SVG_ATTRS}
      strokeWidth={strokeWidth}
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : 'true'}
      aria-label={title}
      focusable="false"
      data-sport-icon={ICONS[name] ? name : 'fallback'}
      data-testid={`sport-icon-${ICONS[name] ? name : 'fallback'}`}
      {...rest}
    >
      {nodes.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}

/** 파스텔 배경 박스 + 진한 라인 아이콘 (카드 썸네일·카테고리 그리드용) */
export function SportIconTile({ name, className = 'w-12 h-12 rounded-xl', iconClassName = 'w-6 h-6', strokeWidth }) {
  const tone = sportTone(name);
  return (
    <span className={`shrink-0 inline-flex items-center justify-center ${tone.bg} ${tone.fg} ${className}`} aria-hidden="true">
      <SportIcon name={name} className={iconClassName} strokeWidth={strokeWidth} />
    </span>
  );
}

/** 종목 뱃지: 톤 배경 + 라인 아이콘 + 종목명 */
export function SportBadge({ sport, className = '' }) {
  const tone = sportTone(sport);
  return (
    <span
      className={`shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md ${tone.bg} ${tone.fg} ${className}`}
    >
      <SportIcon name={sport} className="w-3.5 h-3.5" strokeWidth={2} />
      {sport}
    </span>
  );
}

const escapeAttr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// React prop 이름 → SVG 속성 이름 (viewBox 는 SVG 에서도 camelCase 그대로)
const SVG_ATTR_NAME = { strokeWidth: 'stroke-width', strokeLinecap: 'stroke-linecap', strokeLinejoin: 'stroke-linejoin' };
const toKebab = (k) => SVG_ATTR_NAME[k] || k;

/** React 밖(카카오맵 오버레이 등)에서 쓰는 SVG 문자열 */
export function sportIconMarkup(name, { className = 'w-4 h-4', strokeWidth = 1.8 } = {}) {
  const nodes = ICONS[name] || FALLBACK;
  const attrs = { ...SVG_ATTRS, strokeWidth, class: className, 'aria-hidden': 'true', focusable: 'false' };
  const head = Object.entries(attrs)
    .map(([k, v]) => `${toKebab(k)}="${escapeAttr(v)}"`)
    .join(' ');
  const body = nodes
    .map(([tag, a]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${escapeAttr(v)}"`).join(' ')}/>`)
    .join('');
  return `<svg ${head}>${body}</svg>`;
}
