import type { Meta, StoryObj } from '@storybook/react';

const meta: Meta = {
  title: 'Foundations/Design Tokens',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The Chioma "Golden Hour" design tokens. Values are defined in app/globals.css and mirrored in tailwind.config.ts.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

const palette = [
  { name: 'background', className: 'bg-background text-foreground', hex: 'light / dark' },
  { name: 'ink-950', className: 'bg-ink-950 text-cream', hex: '#08090c' },
  { name: 'ink-900', className: 'bg-ink-900 text-cream', hex: '#0d0e12' },
  { name: 'ink-800', className: 'bg-ink-800 text-cream', hex: '#14161c' },
  { name: 'ink-700', className: 'bg-ink-700 text-cream', hex: '#1c1f27' },
  { name: 'ink-600', className: 'bg-ink-600 text-cream', hex: '#272b35' },
  { name: 'cream', className: 'bg-cream text-ink-900', hex: '#f7f4ec' },
  { name: 'cream-dim', className: 'bg-cream-dim text-ink-900', hex: '#b9b3a4' },
  { name: 'brass-300', className: 'bg-brass-300 text-ink-900', hex: '#ecc06f' },
  { name: 'brass-400', className: 'bg-brass-400 text-ink-900', hex: '#e0a84a' },
  { name: 'brass-500', className: 'bg-brass-500 text-ink-900', hex: '#d18f28' },
  { name: 'brass-600', className: 'bg-brass-600 text-cream', hex: '#b8771c' },
  { name: 'ember', className: 'bg-ember text-cream', hex: '#d96f32' },
];

export const Colors: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-3 p-6 sm:grid-cols-3">
      {palette.map((token) => (
        <div
          key={token.name}
          className={`rounded-xl p-4 shadow-card ${token.className}`}
        >
          <p className="text-sm font-semibold">{token.name}</p>
          <p className="text-xs opacity-80">{token.hex}</p>
        </div>
      ))}
    </div>
  ),
};

export const Typography: Story = {
  render: () => (
    <div className="space-y-4 bg-background p-6 text-foreground">
      <p className="font-display text-4xl">The quick brown fox</p>
      <p className="font-sans text-base">
        Sans body copy uses Inter with the default 0.25rem spacing scale.
      </p>
      <p className="font-mono text-sm">const token = &apos;brass-400&apos;;</p>
    </div>
  ),
};

export const Surfaces: Story = {
  render: () => (
    <div className="space-y-4 bg-ink-950 p-6">
      <article className="rounded-2xl bg-ink-800 p-card text-cream shadow-card">
        <h2 className="font-display text-xl text-brass-400">Card surface</h2>
        <p className="text-cream-dim">
          rounded-2xl · bg-ink-800 · p-card · shadow-card
        </p>
      </article>
      <article className="rounded-xl bg-ink-700 p-card text-cream shadow-card">
        <h2 className="font-display text-xl text-brass-300">Nested surface</h2>
        <p className="text-cream-dim">rounded-xl · bg-ink-700 · p-card</p>
      </article>
    </div>
  ),
};
