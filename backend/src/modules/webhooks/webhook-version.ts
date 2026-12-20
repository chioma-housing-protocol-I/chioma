/**
 * Webhook payload envelope versions, keyed by release date (Stripe-style)
 * rather than an incrementing integer. This lets us ship a breaking envelope
 * change without forcing every subscriber to migrate at once: each endpoint
 * pins the version it was registered with via `WebhookEndpoint.apiVersion`,
 * and every delivery is rendered in that pinned shape until the subscriber
 * opts in to a newer one.
 */
export const WEBHOOK_API_VERSIONS = ['2024-01-01', '2026-01-01'] as const;

export type WebhookApiVersion = (typeof WEBHOOK_API_VERSIONS)[number];

/** Version assigned to new endpoints and used to render dispatcher-internal events. */
export const LATEST_WEBHOOK_API_VERSION: WebhookApiVersion = '2026-01-01';

export const DEFAULT_WEBHOOK_API_VERSION: WebhookApiVersion =
  LATEST_WEBHOOK_API_VERSION;

export type WebhookApiVersionStatus = 'active' | 'deprecated';

export interface WebhookApiVersionConfig {
  version: WebhookApiVersion;
  status: WebhookApiVersionStatus;
  /** ISO date after which deliveries in this version shape stop being sent. */
  sunsetAt?: string;
  description: string;
}

export const WEBHOOK_API_VERSION_CONFIGS: WebhookApiVersionConfig[] = [
  {
    version: '2024-01-01',
    status: 'deprecated',
    description:
      'Legacy envelope: { event, timestamp, data }. No stable event id for deduplication.',
  },
  {
    version: '2026-01-01',
    status: 'active',
    description:
      'Current envelope: { id, type, apiVersion, createdAt, data }. "id" is stable across retries and should be used for idempotency.',
  },
];

export function isSupportedWebhookApiVersion(
  value: string,
): value is WebhookApiVersion {
  return (WEBHOOK_API_VERSIONS as readonly string[]).includes(value);
}

export function getWebhookApiVersionConfig(
  version: WebhookApiVersion,
): WebhookApiVersionConfig | undefined {
  return WEBHOOK_API_VERSION_CONFIGS.find((c) => c.version === version);
}
