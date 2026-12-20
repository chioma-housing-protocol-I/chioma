# Design tokens — "Golden Hour"

Chioma uses a centralized token system so colors, spacing and typography stay
consistent across the component library, Storybook and the app.

The canonical values are defined in `frontend/app/globals.css` inside
`@theme inline` (Tailwind CSS v4 is CSS-first). `frontend/tailwind.config.ts`
mirrors the same tokens for tooling that reads the JavaScript config.

## Colors

### Semantic palette (preferred for new code)

| Token | CSS variable | Value | Use |
| --- | --- | --- | --- |
| `background` | `--color-background` | `#f8f6f0` light / `#0d0e12` dark | Page background |
| `foreground` | `--color-foreground` | `#1c1f27` light / `#f7f4ec` dark | Body text |
| `ink-950` | `--color-ink-950` | `#08090c` | Deepest surface |
| `ink-900` | `--color-ink-900` | `#0d0e12` | Dark surface |
| `ink-800` | `--color-ink-800` | `#14161c` | Raised dark surface |
| `ink-700` | `--color-ink-700` | `#1c1f27` | Borders on dark |
| `ink-600` | `--color-ink-600` | `#272b35` | Muted dark surface |
| `cream` | `--color-cream` | `#f7f4ec` | Text on dark surfaces |
| `cream-dim` | `--color-cream-dim` | `#b9b3a4` | Secondary text on dark |
| `brass-300` | `--color-brass-300` | `#ecc06f` | Highlight |
| `brass-400` | `--color-brass-400` | `#e0a84a` | Primary accent |
| `brass-500` | `--color-brass-500` | `#d18f28` | Accent hover |
| `brass-600` | `--color-brass-600` | `#b8771c` | Accent active |
| `ember` | `--color-ember` | `#d96f32` | Warning and warm highlights |

### Legacy aliases

The `blue`, `indigo`, `purple`, `slate` and `neutral` ramps are remapped to the
brand palette. They remain for existing components only. New code must use the
semantic tokens above.

WCAG note: `slate-400` and `neutral-400` were darkened to `#6b6760` to reach AA
contrast on light surfaces.

## Typography

| Token | CSS variable | Stack |
| --- | --- | --- |
| `font-sans` | `--font-sans` | Inter Variable, system sans-serif |
| `font-display` | `--font-display` | Fraunces Variable, Georgia, serif |
| `font-mono` | `--font-mono` | Geist Mono |

Use the `font-display` utility for headings. It applies optical sizing and
`letter-spacing: -0.02em`.

## Spacing

| Token | Value | Use |
| --- | --- | --- |
| `gutter` | `1.5rem` | Page and grid gutters |
| `section` | `4rem` | Vertical space between page sections |
| `card` | `1.25rem` | Inner padding for cards |

Base spacing still follows the default Tailwind 0.25rem scale.

## Radius and shadows

| Token | CSS variable | Value |
| --- | --- | --- |
| `rounded-xl` | `--radius-xl` | `1rem` |
| `rounded-2xl` | `--radius-2xl` | `1.25rem` |
| `shadow-card` | `--shadow-card` | `0 10px 30px rgba(0, 0, 0, 0.08)` |

## Usage

```tsx
<article className="rounded-2xl bg-ink-800 p-card text-cream shadow-card">
  <h2 className="font-display text-brass-400">Golden Hour</h2>
  <p className="text-cream-dim">Semantic tokens keep the UI consistent.</p>
</article>
```

## Storybook

`frontend/components/ui/DesignTokens.stories.tsx` renders the palette, type
scale and surface examples. Open **Foundations → Design Tokens** in Storybook to
review the tokens.
