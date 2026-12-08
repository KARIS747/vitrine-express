/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#F0FDF4',
          100: '#DCFCE7',
          200: '#BBF7D0',
          300: '#86EFAC',
          400: '#4ADE80',
          500: '#10B981',
          600: '#059669', // Emerald Commerce Green
          700: '#047857',
          800: '#065F46',
          900: '#064E3B',
        },
        ink: {
          950: '#0E1318', // Deep organic slate, not harsh pitch black
          900: '#171E26',
          800: '#232C37',
          700: '#354150',
          600: '#4B596A',
          500: '#6B7A8F',
          400: '#8A99AC',
          300: '#B8C2CE',
          200: '#D5DCE5',
          100: '#ECEFF4',
          50: '#F7F8FA',
        },
        warm: {
          50: '#FAF8F5',  // Warm paper background
          100: '#F4EFEB',
          200: '#E7DDD3',
          300: '#D7C7B7',
          900: '#2C2520',
        },
        alert: {
          50: '#FFFBEB',
          100: '#FEF3C7',
          500: '#F59E0B',
          600: '#D97706', // Warm amber for restock dates
          700: '#B45309',
        },
        ledger: {
          ink: 'rgb(var(--ledger-ink) / <alpha-value>)',
          paper: 'rgb(var(--ledger-paper) / <alpha-value>)',
          surface: 'rgb(var(--ledger-surface) / <alpha-value>)',
          line: 'rgb(var(--ledger-line) / <alpha-value>)',
          muted: 'rgb(var(--ledger-muted) / <alpha-value>)',
          green: 'rgb(var(--ledger-green) / <alpha-value>)',
          'green-soft': 'rgb(var(--ledger-green-soft) / <alpha-value>)',
          brass: 'rgb(var(--ledger-brass) / <alpha-value>)',
          'brass-soft': 'rgb(var(--ledger-brass-soft) / <alpha-value>)',
          red: 'rgb(var(--ledger-red) / <alpha-value>)',
          'red-soft': 'rgb(var(--ledger-red-soft) / <alpha-value>)',
        },
        plan: {
          decouverte: 'rgb(var(--plan-decouverte) / <alpha-value>)',
          pro: 'rgb(var(--plan-pro) / <alpha-value>)',
          premium: 'rgb(var(--plan-premium) / <alpha-value>)',
        }
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Outfit"', 'sans-serif'],
        registry: ['Fraunces', 'Georgia', 'serif'],
        ledger: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        'ledger-mono': ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        'xs': '0 1px 2px 0 rgba(15, 23, 42, 0.05)',
        'subtle': '0 1px 3px 0 rgba(15, 23, 42, 0.05), 0 1px 2px -1px rgba(15, 23, 42, 0.04)',
        'elevated': '0 10px 25px -5px rgba(15, 23, 42, 0.06), 0 8px 10px -6px rgba(15, 23, 42, 0.04)',
        'card': '0 4px 16px -2px rgba(15, 23, 42, 0.05), 0 2px 6px -2px rgba(15, 23, 42, 0.03)',
        'lift': '0 1px 2px rgba(16, 32, 27, 0.05), 0 12px 32px -16px rgba(16, 32, 27, 0.22)',
      },
      backdropBlur: {
        xs: '2px',
      },
      borderRadius: {
        '3xl': '1.5rem',
        '4xl': '2rem',
      }
    },
  },
  plugins: [],
}
