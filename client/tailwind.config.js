/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        void: '#07080D',
        surface: '#0E1019',
        panel: '#141724',
        elevated: '#1B1F30',
        purple: {
          electric: '#8B5CF6',
          bright: '#A855F7',
          glow: '#C084FC'
        },
        lime: {
          neon: '#B8FF2E',
          soft: '#D4FF7A'
        },
        blue: {
          cyber: '#38BDF8',
          deep: '#2563EB'
        },
        pink: {
          pulse: '#F472B6'
        }
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace']
      },
      boxShadow: {
        'glow-purple': '0 0 28px -6px rgba(139, 92, 246, 0.45)',
        'glow-lime': '0 0 24px -6px rgba(184, 255, 46, 0.4)'
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        float: 'float 4s ease-in-out infinite'
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-4px)' }
        }
      }
    }
  },
  plugins: []
};
