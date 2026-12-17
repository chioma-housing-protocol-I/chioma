# Health Checks (#1945)

Written from the source; not verified by building or running the application.

## Endpoints

| Endpoint               | Returns                                                         |
| ---------------------- | --------------------------------------------------------------- |
| `GET /health`          | Overall status and per-dependency results                       |
| `GET /health/detailed` | The same, plus environment, Node version, platform, PID, memory |

Both are excluded from the `api` prefix. The Kubernetes liveness, readiness and startup probes use `/health` (`k8s/deployment.yaml`). URI versioning is enabled with default version `1` and the controller is not version-neutral, so confirm the served path against a running instance.

## Response

```json
{
  "status": "warning",
  "timestamp": "2026-01-01T00:00:00.000Z",
  "version": "1.0.0",
  "uptime": 3600,
  "services": {
    "database": { "status": "up", "criticality": "critical" },
    "redis": { "status": "down", "criticality": "degraded" }
  }
}
```

| Overall   | HTTP | When                                              |
| --------- | ---- | ------------------------------------------------- |
| `ok`      | 200  | No failing or warning dependency                  |
| `warning` | 200  | A `degraded` dependency is failing or warning     |
| `error`   | 503  | A `critical` dependency is failing                |

## Dependencies

Classification is defined in `src/health/health.constants.ts`.

| Name            | Criticality | Rationale                                       |
| --------------- | ----------- | ----------------------------------------------- |
| `database`      | critical    | Nothing can be served without Postgres          |
| `redis`         | degraded    | Caching, queues, locks and rate limiting suffer |
| `elasticsearch` | degraded    | Search falls back to PostgreSQL                 |
| `stellar`       | degraded    | On-chain writes are queued and retried          |
| `soroban`       | degraded    | On-chain writes are queued and retried          |
| `memory`        | degraded    | Warning signal only                             |

Redis and Elasticsearch can report `skipped` when not configured; this does not affect the overall status. Keep only request-blocking dependencies `critical`, because a 503 on the liveness probe restarts the pod.

## Known defect

`health.controller.ts` calls `this.sorobanHealthIndicator`, but the controller does not inject it and `health.module.ts` does not provide `SorobanHealthIndicator`. This should fail type checking, and the health endpoints are not expected to work as written until it is wired up.
