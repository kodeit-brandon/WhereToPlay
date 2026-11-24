/* SVG 모양·속성 자체를 검증하는 테스트라 DOM 노드를 직접 읽는다 */
/* eslint-disable testing-library/no-node-access, testing-library/no-container */
import { render, screen, within } from '@testing-library/react';
import SportIcon, { SportBadge, hasSportIcon, sportIconMarkup, sportTone } from './SportIcon';

const SUPPORTED = ['배드민턴', '풋살', '축구', '농구', '테니스', '배구', '야구', '탁구', '달리기'];

const shapeOf = (name) => {
  const { container } = render(<SportIcon name={name} />);
  return container.querySelector('svg').innerHTML;
};

test('지원 종목은 모두 전용 라인 아이콘이 있고, 서로 모양이 겹치지 않는다', () => {
  SUPPORTED.forEach((n) => expect(hasSportIcon(n)).toBe(true));
  const shapes = SUPPORTED.map(shapeOf);
  expect(new Set(shapes).size).toBe(SUPPORTED.length);
  expect(shapeOf('풋살')).not.toBe(shapeOf('축구'));
});

test('lucide 규격(24x24, stroke 1.8, round)으로 그리고 색은 currentColor', () => {
  const { container } = render(<SportIcon name="농구" className="w-6 h-6 text-orange-600" />);
  const svg = container.querySelector('svg');
  expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
  expect(svg).toHaveAttribute('stroke-width', '1.8');
  expect(svg).toHaveAttribute('stroke-linecap', 'round');
  expect(svg).toHaveAttribute('stroke-linejoin', 'round');
  expect(svg).toHaveAttribute('stroke', 'currentColor');
  expect(svg).toHaveAttribute('aria-hidden', 'true');
  expect(svg).toHaveClass('text-orange-600');
});

test('등록되지 않은 종목은 기본 아이콘으로, 색은 이름별로 일정하게', () => {
  const { container } = render(<SportIcon name="피클볼" />);
  expect(container.querySelector('svg')).toHaveAttribute('data-sport-icon', 'fallback');
  expect(sportTone('피클볼')).toEqual(sportTone('피클볼'));
  expect(sportTone('배드민턴')).toEqual({ bg: 'bg-sky-50', fg: 'text-sky-600' });
});

test('지도 핀용 SVG 문자열도 같은 모양을 만든다', () => {
  const html = sportIconMarkup('테니스', { className: 'w-4 h-4' });
  expect(html).toMatch(/^<svg [^>]*viewBox="0 0 24 24"[^>]*stroke-width="1.8"/);
  expect(html).toContain('class="w-4 h-4"');
  const div = document.createElement('div');
  div.innerHTML = html;
  expect(div.querySelector('svg').innerHTML.replace(/\s/g, '')).toBe(shapeOf('테니스').replace(/\s/g, ''));
});

test('종목 뱃지는 톤 색 + 아이콘 + 종목명', () => {
  render(<SportBadge sport="야구" />);
  const badge = screen.getByText('야구');
  expect(badge).toHaveClass('bg-red-50', 'text-red-500');
  expect(within(badge).getByTestId('sport-icon-야구')).toBeInTheDocument();
});
