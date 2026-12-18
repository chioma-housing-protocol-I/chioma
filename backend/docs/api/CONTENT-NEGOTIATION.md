# Content negotiation (#1936)

Send an `Accept` header to choose the response format.

| `Accept` | Response |
| --- | --- |
| absent, `*/*`, `application/json` | JSON (default) |
| `text/csv` | CSV |
| `application/xml`, `text/xml` | XML |

- XML or CSV is used only when it has a higher `q` value than JSON. Headers that include `text/html` (browsers) get JSON.
- Unsupported types get JSON.
- Error responses are always JSON.
- Strings, files, streams and handlers that write to the response themselves are not converted.
- CSV: lists and paginated responses give one row per item, and the pagination totals are not included. Nested values are written as JSON. Text cells that could run as spreadsheet formulas are prefixed with `'`.
- XML: the root element is `response`, list entries are `item`, and keys that are not valid element names become `entry key="..."`.

Implementation: `src/common/interceptors/content-negotiation.interceptor.ts`.
