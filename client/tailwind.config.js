/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        navy: {
          950: '#060D1A',
          900: '#0C1628',
          850: '#101D33',
          800: '#152540',
          700: '#1E3254',
          600: '#2A4470',
        },
        pitch: {
          400: '#34D399',
          500: '#10B981',
          600: '#059669',
        },
      },
      keyframes: {
        slideIn: {
          '0%': { opacity: '0', transform: 'translateY(-8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scorePop: {
          '0%': { transform: 'scale(1)' },
          '40%': { transform: 'scale(1.06)' },
          '100%': { transform: 'scale(1)' },
        },
        flashBoundary: {
          '0%': { boxShadow: '0 0 0 0 rgba(16, 185, 129, 0.55)' },
          '100%': { boxShadow: '0 0 0 14px rgba(16, 185, 129, 0)' },
        },
      },
      animation: {
        'slide-in': 'slideIn 0.28s ease-out',
        'score-pop': 'scorePop 0.35s ease-out',
        'flash-boundary': 'flashBoundary 0.8s ease-out',
      },
    },
  },
  plugins: [],
};
