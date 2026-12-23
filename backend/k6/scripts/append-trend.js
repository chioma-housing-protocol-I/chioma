#!/usr/bin/env node
/**
 * Appends one run's key metrics from a k6 `--summary-export` JSON file to a
 * line-delimited history file, so successive load-test.js runs (#2262) can
 * be compared for trends instead of each run's results being thrown away
 * once the CI artifact retention window expires.
 *
 * Usage:
 *   node append-trend.js <summary.json> <history.jsonl> [vusPeak] [baseUrl]
 */
const fs = require('fs');
const path = require('path');

const SCENARIOS = {
  search: { durationMetric: 'http_req_duration{scenario:search}', errorMetric: 'search_errors' },
  booking_creation: {
    durationMetric: 'http_req_duration{scenario:booking_creation}',
    errorMetric: 'booking_errors',
  },
  payment_submission: {
    durationMetric: 'http_req_duration{scenario:payment_submission}',
    errorMetric: 'payment_errors',
  },
};

function extractScenarioMetrics(summary) {
  const metrics = summary.metrics || {};
  const result = {};

  for (const [scenario, keys] of Object.entries(SCENARIOS)) {
    const duration = metrics[keys.durationMetric];
    const error = metrics[keys.errorMetric];

    result[scenario] = {
      p95: duration?.values?.['p(95)'] ?? null,
      p99: duration?.values?.['p(99)'] ?? null,
      error_rate: error?.values?.rate ?? null,
    };
  }

  return result;
}

function buildRecord(summary, { vusPeak, baseUrl, timestamp } = {}) {
  return {
    timestamp: timestamp || new Date().toISOString(),
    vus_peak: vusPeak != null && vusPeak !== '' ? Number(vusPeak) : null,
    base_url: baseUrl || null,
    scenarios: extractScenarioMetrics(summary),
  };
}

function appendRecord(historyPath, record) {
  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  fs.appendFileSync(historyPath, `${JSON.stringify(record)}\n`, 'utf8');
}

function run(argv) {
  const [summaryPath, historyPath, vusPeak, baseUrl] = argv;

  if (!summaryPath || !historyPath) {
    throw new Error('Usage: append-trend.js <summary.json> <history.jsonl> [vusPeak] [baseUrl]');
  }

  const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  const record = buildRecord(summary, { vusPeak, baseUrl });
  appendRecord(historyPath, record);
  return record;
}

module.exports = { extractScenarioMetrics, buildRecord, appendRecord, run, SCENARIOS };

if (require.main === module) {
  const record = run(process.argv.slice(2));
  console.log(`Appended trend record: ${JSON.stringify(record)}`);
}
