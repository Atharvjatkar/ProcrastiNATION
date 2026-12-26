/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        void: '#0B0A09',
        surface: '#13110F',
        panel: '#1A1714',
        elevated: '#231F1B',
        parchment: '#F3ECE1',
        stone: {
          light: '#F5EFE6',
          muted: '#B6ACA0',
          dim: '#877D71'
        },
        amber: {
          action: '#D9822B',
          bright: '#E5923C'
        },
        rust: {
          alert: '#E8846B',
          deep: '#A63A2B'
        },
        sage: {
          ok: '#8FA876'
        }
      },
      fontFamily: {
        editorial: ['"Bebas Neue"', 'sans-serif'],
        display: ['"Bebas Neue"', '"Jost"', '"Noto Sans Devanagari"', 'sans-serif'],
        sans: ['"Jost"', '"Noto Sans Devanagari"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace']
      }
    }
  },
  plugins: []
};
