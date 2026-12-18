# Property listing pagination (#1935)

```
GET /api/v1/properties?page=2&limit=50
```

## Parameters

| Name | Default | Rules |
| --- | --- | --- |
| `page` | 1 | Integer, at least 1 |
| `limit` | 20 (`DEFAULT_PAGE_SIZE`) | Integer from 1 to 100 (`MAX_PAGE_SIZE`) |
| `sortBy` | `createdAt` | `createdAt`, `updatedAt`, `price`, `bedrooms`, `bathrooms`, `area`, `title` |
| `sortOrder` | `DESC` | `ASC` or `DESC` |

## Response metadata

The envelope is `{ data, total, page, limit, totalPages }`.

## Differences from the issue text

- The issue asks for 50 items per page. The default is 20; clients can pass `limit=50`.
- The issue mentions `limit`/`offset`. The API takes `page`/`limit`; the offset is `(page - 1) * limit`.

## Note

Sorting uses a single column, so rows with equal values may move between pages.
