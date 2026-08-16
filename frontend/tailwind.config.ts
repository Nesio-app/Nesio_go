import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        nesio: {
          bg: 'var(--nesio-bg)',
          card: 'var(--nesio-card)',
          ink: 'var(--nesio-ink)',
          muted: 'var(--nesio-muted)',
          accent: 'var(--nesio-accent)',
          accentLight: 'var(--nesio-accent-light)',
          accentSoft: 'var(--nesio-accent-soft)',
          border: 'var(--nesio-border)',
          iconBg: 'var(--nesio-icon-bg)',
          tabBar: 'var(--nesio-card)',
        },
        portal: {
          accent: 'var(--portal-accent)',
          blueDeep: 'var(--portal-blue-deep)',
          blueMid: 'var(--portal-blue-mid)',
          blueLight: 'var(--portal-blue-light)',
          ink: 'var(--portal-ink)',
          muted: 'var(--portal-muted)',
          line: 'var(--portal-line)',
          bg: 'var(--portal-bg)',
        },
        status: {
          go: 'var(--status-go)',
          goSoft: 'var(--status-go-soft)',
          gentle: 'var(--status-gentle)',
          gentleSoft: 'var(--status-gentle-soft)',
          calm: 'var(--status-calm)',
          calmSoft: 'var(--status-calm-soft)',
          risk: 'var(--status-risk)',
          riskSoft: 'var(--status-risk-soft)',
        },
      },
      fontFamily: {
        sans: ['"Noto Sans SC"', 'system-ui', 'sans-serif'],
        serif: ['"Noto Serif SC"', 'Georgia', 'serif'],
      },
      borderRadius: {
        '2xl': '16px',
        '3xl': '20px',
      },
      boxShadow: {
        'card': 'var(--shadow-card)',
        'float': 'var(--shadow-raise)',
        'fab': 'var(--shadow-fab)',
        'pop': 'var(--shadow-pop)',
      },
    },
  },
  plugins: [],
} satisfies Config
