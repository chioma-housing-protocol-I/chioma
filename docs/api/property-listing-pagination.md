# Property Listing Pagination

Related issue: #1956

This document describes the pagination contract for `GET /api/properties`.
It is the spec that the implementation and its tests should follow.

## Query parameters

| Parameter | Type    | Default | Constraints   | Description                      |
| --------- | ------- | ------- | ------------- | -------------------------------- |
| `limit`   | integer | `50`    | `1` – `100`   | Maximum number of items returned |
| `offset`  | integer | `0`     | `>= 0`        | Number of items to skip          |

- If you leave out a parameter, its default is used.
- A value outside its allowed range gets a `400 Bad Request` response, using the standard validation error format.
- Pagination runs after filtering and sorting, so `total` counts only the filtered result set.

## Response shape

```json
{
  "data": [ /* property objects */ ],
  "meta": {
    "total": 237,
    "limit": 50,
    "offset": 0,
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

| Field             | Description                                   |
| ----------------- | --------------------------------------------- |
| `total`           | Total number of items that match the filters |
| `limit`           | The limit applied to this response           |
| `offset`          | The offset applied to this response          |
| `hasNextPage`     | `offset + limit < total`                      |
| `hasPreviousPage` | `offset > 0`                                  |

## Examples

```bash
# First page with the default size (50)
curl "http://localhost:3000/api/properties"

# Second page of 20 items
curl "http://localhost:3000/api/properties?limit=20&offset=20"
```

## Client guidance

- To fetch the next page, add `limit` to `offset`. Stop when `hasNextPage` is `false`.
- Do not assume `data.length === limit`, because the last page can be shorter.
- For large or deep result sets, prefer narrower filters over high offsets. High offsets make the database scan and skip more rows.
