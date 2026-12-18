# Prometheus metrics endpoint (#1946)

`MonitoringController.getMetrics` returns the `prom-client` registry held by `MetricsService`.

## Request, latency and error metrics

| Metric | Type | Labels |
| --- | --- | --- |
| `http_requests_total` | counter | `route`, `method`, `status_class` |
| `http_errors_total` (4xx and 5xx) | counter | `route`, `method`, `status_class` |
| `http_request_duration_ms` | histogram | `route`, `method`, `status_class` |
| `http_endpoint_latency_seconds` | histogram | `endpoint`, `method`, `status_class` |

The registry also includes Node.js default metrics and application metrics (database, queues, blockchain, cache, web vitals).

## Example queries

```promql
sum(rate(http_requests_total[5m]))
sum(rate(http_errors_total{status_class="5xx"}[5m])) / sum(rate(http_requests_total[5m]))
histogram_quantile(0.95, sum by (le, endpoint) (rate(http_endpoint_latency_seconds_bucket[5m])))
```

## Path: check before relying on `/metrics`

The Prometheus config, Kubernetes annotations and Datadog config all scrape `/metrics`. `main.ts` excludes `metrics` from the `api` prefix, but it also enables URI versioning with default version `1`, and the controller is not marked version-neutral. From reading the code, the running application would serve this at `/v1/metrics`. This has not been confirmed by running it.

## Other notes

- The controller has no authentication guard on this route. Restrict access at the network or ingress level.
- `route` falls back to the raw request path when no route template is available, which can raise label cardinality.
