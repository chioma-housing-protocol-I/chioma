# Performance Profiling

Budget checks tell you *whether* you're too heavy. This tells you *where* the
weight is (#2344) — the report `check-bundle-size.js` can't give you, because a
gate only answers pass/fail.

## Run it

```bash
pnpm run build
pnpm run perf:profile
# or, to see more rows:
node scripts/profile-performance.js --top=15
```

It reads the same Turbopack output as the bundle-size check
(`.next/diagnostics/route-bundle-stats.json`), so a production `next build`
must have run first.

## What it reports

- **Per-route first-load JS**, heaviest first. Each route's *own* chunks —
  chunks loaded by every route are treated as shared and excluded here, so a
  route doesn't look heavy just because it inherits the framework.
- **Largest chunks**, heaviest first, with how many routes load each one. A
  big chunk marked `(shared)` is on every route and is the most expensive
  kind of bottleneck; a big chunk with `Routes 1` is a candidate for
  lazy-loading.
- **Shared baseline** — the total framework/runtime weight every route pays.

Each row also shows its share of the matching total, so you can see at a
glance whether one route (or one chunk) dominates.

## Reading it

Optimize top-down. The first rows are where the seconds are:

- A heavy **route** → split it: `next/dynamic` on below-the-fold components,
  route-level code splitting, or move logic server-side.
- A heavy **shared chunk** → check what pulled it in (run
  `pnpm run analyze` for the interactive treemap) and replace or lazy-load the
  offender. `next.config.ts` already opts `lucide-react`, `date-fns`,
  `recharts`, and `framer-motion` into `optimizePackageImports`.
- Then re-run `pnpm run size:check` to confirm the budgets still hold.

## How it fits with the other checks

| Tool | Question it answers | Gates CI? |
| --- | --- | --- |
| `perf:profile` (this) | Where is the weight? | No — informational |
| `size:check` | Are we over the JS budget? | Yes (`maxKB`) |
| `perf:budget` (Lighthouse CI) | Are Core Web Vitals within budget? | Yes |
| `/vitals` dashboard | How are real users experiencing it? | No — observability |
| `analyze` | What is *inside* a chunk? | No — interactive |

Profiling is deliberately non-blocking: it's a diagnostic you run while
investigating, and its numbers (raw bytes) are for ranking, not for asserting
limits — that's what [`bundle-budgets.json`](../bundle-budgets.json) and the
checks above are for.
