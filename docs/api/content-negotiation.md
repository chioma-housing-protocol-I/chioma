# API Content Negotiation (JSON / XML / CSV)

Related issue: #1958

This document describes how the API picks a response format from the client's `Accept` header.

## Supported media types

| Media type         | Format | Notes                                               |
| ------------------ | ------ | --------------------------------------------------- |
| `application/json` | JSON   | Default. Used when `Accept` is missing or `*/*`      |
| `application/xml`  | XML    | Root element `<response>`. Array items become `<item>` |
| `text/csv`         | CSV    | Only for collection (list) endpoints                |

## Negotiation rules

1. The server reads the `Accept` header and respects quality values. For example, `Accept: text/csv;q=0.9, application/json;q=0.5` selects CSV.
2. If `Accept` is missing, or is `*/*` or `application/*`, the response is JSON.
3. If no requested type is supported, the server returns `406 Not Acceptable` with a JSON error body.
4. The response always sets `Content-Type` to the chosen format. It also sets `Vary: Accept`, so that caches and CDNs keep a separate copy for each format.
5. Error responses (`4xx`/`5xx`) are always JSON, whatever the `Accept` header says. This keeps error handling predictable.

## CSV specifics

- The first row is a header that lists the field names.
- Nested objects are flattened into dot-notation columns, for example `address.city`.
- Arrays are joined with `;` inside a single quoted cell.
- Pagination metadata goes in response headers instead of the body: `X-Total-Count`, `X-Limit`, `X-Offset`.

## Examples

```bash
curl -H "Accept: application/json" http://localhost:3000/api/properties
curl -H "Accept: application/xml"  http://localhost:3000/api/properties
curl -H "Accept: text/csv"         http://localhost:3000/api/properties -o properties.csv
```
