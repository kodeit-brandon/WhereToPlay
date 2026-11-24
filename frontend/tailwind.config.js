const colors = require('tailwindcss/colors');

/**
 * WhereToPlay 디자인 토큰 (카카오맵 스타일 리뉴얼)
 *  - brand-500 #2563EB 메인 포인트 / brand-600 #1D4ED8 hover / brand-50 #EFF6FF 연한 뱃지·배경
 *  - gray 계열은 slate 로 통일: gray-50 #F8FAFC 배경, gray-200 #E2E8F0 테두리,
 *    gray-500 #64748B 보조 텍스트, gray-900 #0F172A 본문 텍스트
 *  - 카드 rounded-2xl(16px), 버튼 rounded-xl(12px), 은은한 shadow-card
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        gray: colors.slate,
        brand: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          200: '#BFDBFE',
          300: '#93C5FD',
          400: '#3B82F6',
          500: '#2563EB',
          600: '#1D4ED8',
          700: '#1E40AF',
        },
        navy: '#0F172A',
      },
      fontFamily: {
        sans: [
          '"Pretendard Variable"',
          'Pretendard',
          '-apple-system',
          'BlinkMacSystemFont',
          'system-ui',
          '"Apple SD Gothic Neo"',
          '"Noto Sans KR"',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 16px rgba(15, 23, 42, 0.05)',
        float: '0 2px 6px rgba(15, 23, 42, 0.08), 0 8px 24px rgba(15, 23, 42, 0.12)',
        sheet: '0 -4px 24px rgba(15, 23, 42, 0.12)',
        nav: '0 -1px 0 #E2E8F0',
      },
    },
  },
  plugins: [],
};
