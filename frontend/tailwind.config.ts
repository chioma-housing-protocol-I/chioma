import type { Config } from 'tailwindcss';

/**
 * Tailwind configuration for the Chioma "Golden Hour" design system.
 *
 * The canonical token values live in `app/globals.css` under `@theme inline`
 * (Tailwind CSS v4 is CSS-first). This file mirrors those tokens so tooling and
 * older integrations that read the Tailwind config still see the same palette,
 * spacing, typography, radius and shadow scales.
 *
 * Prefer the semantic classes (`bg-ink-900`, `text-brass-400`, `font-display`)
 * in new code. See `docs/design-tokens.md` for the full reference.
 */
const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './stories/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        background: 'var(--color-background)',
        foreground: 'var(--color-foreground)',
        ink: {
          950: 'var(--color-ink-950)',
          900: 'var(--color-ink-900)',
          800: 'var(--color-ink-800)',
          700: 'var(--color-ink-700)',
          600: 'var(--color-ink-600)',
        },
        cream: {
          DEFAULT: 'var(--color-cream)',
          dim: 'var(--color-cream-dim)',
        },
        brass: {
          300: 'var(--color-brass-300)',
          400: 'var(--color-brass-400)',
          500: 'var(--color-brass-500)',
          600: 'var(--color-brass-600)',
        },
        ember: 'var(--color-ember)',
        brand: {
          blue: 'var(--color-brand-blue)',
          'blue-dark': 'var(--color-brand-blue-dark)',
          accent: 'var(--color-brand-accent)',
          green: 'var(--color-brand-green)',
          orange: 'var(--color-brand-orange)',
        },
      },
      fontFamily: {
        sans: 'var(--font-sans)',
        display: 'var(--font-display)',
        mono: 'var(--font-mono)',
      },
      spacing: {
        gutter: '1.5rem',
        section: '4rem',
        card: '1.25rem',
      },
      borderRadius: {
        xl: 'var(--radius-xl)',
        '2xl': 'var(--radius-2xl)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
      },
    },
  },
  plugins: [],
};

export default config;
