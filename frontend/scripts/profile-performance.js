#!/usr/bin/env node
/**
 * profile-performance.js
 *
 * Profiles the production build's JavaScript and ranks the biggest
 * contributors, so you can see *where* the weight is before deciding what to
 * optimize (#2344).
 *
 * `check-bundle-size.js` answers "are we over budget?" (a pass/fail gate).
 * This answers "what is the bottleneck?" — it ranks each route's own
 * first-load JS and the largest individual chunks, largest first, and shows
 * each as a share of the total.
 *
 * Exit codes:
 *   0 — profile produced (informational; it does not gate CI on its own)
 *   1 — build output missing in CI (nothing to profile)
 *
 * Usage:
 *   node scripts/profile-performance.js
 *   node scripts/profile-performance.js --top=15
 *   pnpm run perf:profile
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { classifyChunks, getRouteSizeBytes } = require('./check-bundle-size.js');

// ─── Config ──────────────────────────────────────────────────────────────────

const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, '.next');
const DEFAULT_TOP = 10;
const IS_CI =
  process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function pad(str, len) {
  return String(str).padEnd(len, ' ');
}

function formatKB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function percentOfTotal(part, total) {
  if (!total) return 0;
  return (part / total) * 100;
}

function formatPercent(part, total) {
  return `${percentOfTotal(part, total).toFixed(1)}%`;
}

function parseTopN(args) {
  const arg = args.find((a) => a.startsWith('--top='));
  if (!arg) return DEFAULT_TOP;
  const value = Number.parseInt(arg.split('=')[1], 10);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_TOP;
}

function readChunkSize(chunkPath) {
  try {
    return fs.statSync(path.join(ROOT, chunkPath)).size;
  } catch {
    return 0;
  }
}

function loadRouteBundleStats() {
  const statsPath = path.join(
    BUILD_DIR,
    'diagnostics',
    'route-bundle-stats.json',
  );
  try {
    const stats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
    return Array.isArray(stats) ? stats : null;
  } catch {
    return null;
  }
}

// ─── Profiling ───────────────────────────────────────────────────────────────
//
// Both profiles are built from the same Turbopack route stats that
// `check-bundle-size.js` reads. A chunk that appears in every route's first
// load is "shared" (framework/runtime); everything else is a route's own
// weight. Ranking is done on raw (uncompressed) bytes — that is what tells
// you which file is the bottleneck, not the gzip size that ships.

function buildChunkIndex(routeStats) {
  const index = new Map();
  for (const { firstLoadChunkPaths } of routeStats) {
    for (const chunk of firstLoadChunkPaths || []) {
      index.set(chunk, (index.get(chunk) || 0) + 1);
    }
  }
  return index;
}

function rankBottlenecks(entries, topN = DEFAULT_TOP) {
  return [...entries]
    .filter((entry) => entry.sizeBytes > 0)
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, topN);
}

function profileRoutes(routeStats, sharedChunks) {
  return routeStats.map(({ route }) => ({
    route,
    sizeBytes: getRouteSizeBytes(route, routeStats, sharedChunks),
  }));
}

function profileChunks(routeStats) {
  const index = buildChunkIndex(routeStats);
  return [...index.entries()].map(([chunk, routeCount]) => ({
    chunk,
    sizeBytes: readChunkSize(chunk),
    routeCount,
  }));
}

// ─── Reporting ───────────────────────────────────────────────────────────────

function printRouteTable(routes, total, topN) {
  const ranked = rankBottlenecks(routes, topN);
  const COL = { route: 24, size: 12, share: 10 };
  const header =
    pad('Route', COL.route) +
    pad('Size', COL.size) +
    pad('Share', COL.share);
  const divider = '─'.repeat(header.length);

  console.log('\n\x1b[1mPer-route first-load JS (heaviest first)\x1b[0m');
  console.log(divider);
  console.log(header);
  console.log(divider);

  for (const { route, sizeBytes } of ranked) {
    console.log(
      pad(route, COL.route) +
        pad(formatKB(sizeBytes), COL.size) +
        pad(formatPercent(sizeBytes, total), COL.share),
    );
  }
  console.log(divider);
}

function printChunkTable(chunks, total, topN, sharedChunks) {
  const ranked = rankBottlenecks(chunks, topN);
  const COL = { chunk: 40, size: 12, share: 10, routes: 8 };
  const header =
    pad('Chunk', COL.chunk) +
    pad('Size', COL.size) +
    pad('Share', COL.share) +
    pad('Routes', COL.routes);
  const divider = '─'.repeat(header.length);

  console.log('\n\x1b[1mLargest chunks (heaviest first)\x1b[0m');
  console.log(divider);
  console.log(header);
  console.log(divider);

  for (const { chunk, sizeBytes, routeCount } of ranked) {
    const shared = sharedChunks.has(chunk) ? ' (shared)' : '';
    console.log(
      pad(chunk, COL.chunk) +
        pad(formatKB(sizeBytes), COL.size) +
        pad(formatPercent(sizeBytes, total), COL.share) +
        pad(routeCount, COL.routes) +
        shared,
    );
  }
  console.log(divider);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

function main() {
  const topN = parseTopN(process.argv.slice(2));

  if (!fs.existsSync(BUILD_DIR)) {
    const message =
      '⚠ .next/ directory not found. Run `pnpm run build` before profiling.';
    if (IS_CI) {
      console.error(`\x1b[31m✗ ${message}\x1b[0m`);
      process.exit(1);
    }
    console.warn(`\x1b[33m${message}\x1b[0m`);
    process.exit(0);
  }

  const routeStats = loadRouteBundleStats();
  if (!routeStats || routeStats.length === 0) {
    const message =
      '⚠ .next/diagnostics/route-bundle-stats.json not found. Run `pnpm run build` (Turbopack) before profiling.';
    if (IS_CI) {
      console.error(`\x1b[31m✗ ${message}\x1b[0m`);
      process.exit(1);
    }
    console.warn(`\x1b[33m${message}\x1b[0m`);
    process.exit(0);
  }

  const sharedChunks = classifyChunks(routeStats);

  const routes = profileRoutes(routeStats, sharedChunks);
  const routeTotal = routes.reduce((sum, r) => sum + r.sizeBytes, 0);

  const chunks = profileChunks(routeStats);
  const chunkTotal = chunks.reduce((sum, c) => sum + c.sizeBytes, 0);
  const sharedTotal = [...sharedChunks].reduce(
    (sum, chunk) => sum + readChunkSize(chunk),
    0,
  );

  console.log('\n\x1b[1m🔍 Frontend Performance Profile\x1b[0m');
  printRouteTable(routes, routeTotal, topN);
  printChunkTable(chunks, chunkTotal, topN, sharedChunks);

  console.log(
    `\n\x1b[2mShared baseline: ${formatKB(sharedTotal)} across ${sharedChunks.size} chunk(s) loaded on every route.\x1b[0m`,
  );
  console.log(
    '\x1b[2mOptimize the top rows first — that is where the seconds are.\x1b[0m\n',
  );

  process.exit(0);
}

if (require.main === module) {
  main();
}

module.exports = {
  buildChunkIndex,
  rankBottlenecks,
  percentOfTotal,
  formatKB,
  parseTopN,
  profileRoutes,
  profileChunks,
};
