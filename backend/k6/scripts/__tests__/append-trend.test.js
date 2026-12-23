const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { extractScenarioMetrics, buildRecord, appendRecord, run } = require('../append-trend');

function fixtureSummary() {
  return {
    metrics: {
      'http_req_duration{scenario:search}': { values: { 'p(95)': 1200.5, 'p(99)': 2400.1 } },
      search_errors: { values: { rate: 0.01 } },
      'http_req_duration{scenario:booking_creation}': { values: { 'p(95)': 1800, 'p(99)': 3500 } },
      booking_errors: { values: { rate: 0.02 } },
      'http_req_duration{scenario:payment_submission}': { values: { 'p(95)': 2100, 'p(99)': 4200 } },
      payment_errors: { values: { rate: 0 } },
    },
  };
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'k6-trend-test-'));
}

test('extractScenarioMetrics reads p95/p99/error_rate for each scenario', () => {
  const metrics = extractScenarioMetrics(fixtureSummary());
  assert.deepEqual(metrics.search, { p95: 1200.5, p99: 2400.1, error_rate: 0.01 });
  assert.deepEqual(metrics.booking_creation, { p95: 1800, p99: 3500, error_rate: 0.02 });
  assert.deepEqual(metrics.payment_submission, { p95: 2100, p99: 4200, error_rate: 0 });
});

test('extractScenarioMetrics nulls out missing metrics instead of throwing', () => {
  const metrics = extractScenarioMetrics({ metrics: {} });
  assert.deepEqual(metrics.search, { p95: null, p99: null, error_rate: null });
});

test('buildRecord carries vus_peak, base_url, and a timestamp', () => {
  const record = buildRecord(fixtureSummary(), {
    vusPeak: '100',
    baseUrl: 'https://staging-api.chioma.com',
    timestamp: '2026-12-23T00:00:00.000Z',
  });
  assert.equal(record.vus_peak, 100);
  assert.equal(record.base_url, 'https://staging-api.chioma.com');
  assert.equal(record.timestamp, '2026-12-23T00:00:00.000Z');
  assert.equal(record.scenarios.search.p95, 1200.5);
});

test('buildRecord defaults vus_peak/base_url to null when not provided', () => {
  const record = buildRecord(fixtureSummary(), {});
  assert.equal(record.vus_peak, null);
  assert.equal(record.base_url, null);
});

test('appendRecord creates the history file and its parent directory', () => {
  const dir = tmpDir();
  const historyPath = path.join(dir, 'nested', 'history.jsonl');
  const record = buildRecord(fixtureSummary(), { vusPeak: 100 });

  appendRecord(historyPath, record);

  const lines = fs.readFileSync(historyPath, 'utf8').trim().split('\n');
  assert.equal(lines.length, 1);
  assert.deepEqual(JSON.parse(lines[0]), record);
});

test('appendRecord appends to an existing history file without overwriting it', () => {
  const dir = tmpDir();
  const historyPath = path.join(dir, 'history.jsonl');
  const first = buildRecord(fixtureSummary(), { vusPeak: 20 });
  const second = buildRecord(fixtureSummary(), { vusPeak: 100 });

  appendRecord(historyPath, first);
  appendRecord(historyPath, second);

  const lines = fs.readFileSync(historyPath, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.equal(JSON.parse(lines[0]).vus_peak, 20);
  assert.equal(JSON.parse(lines[1]).vus_peak, 100);
});

test('run reads a summary file from disk and appends a trend record', () => {
  const dir = tmpDir();
  const summaryPath = path.join(dir, 'summary.json');
  const historyPath = path.join(dir, 'history.jsonl');
  fs.writeFileSync(summaryPath, JSON.stringify(fixtureSummary()));

  const record = run([summaryPath, historyPath, '100', 'http://localhost:5000']);

  assert.equal(record.vus_peak, 100);
  const lines = fs.readFileSync(historyPath, 'utf8').trim().split('\n');
  assert.equal(lines.length, 1);
});

test('run throws a clear error when required arguments are missing', () => {
  assert.throws(() => run([]), /Usage: append-trend\.js/);
});
