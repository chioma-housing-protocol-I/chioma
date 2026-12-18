# Property reviews endpoint (#1947)

```
GET /api/v1/properties/:id/reviews?page=1&limit=20
```

Implemented in `PropertiesController.getPropertyReviews`. No authentication guard is applied to the route.

## Parameters

| Name | In | Rules |
| --- | --- | --- |
| `id` | path | Property UUID |
| `page` | query | Integer, at least 1, default 1 |
| `limit` | query | Integer, at least 1, with the shared default and maximum page size |

## Responses

- `200`: paginated envelope (`data`, `total`, `page`, `limit`, `totalPages`). A published property without reviews returns an empty `data`.
- `400`: `id` is not a UUID, or a pagination value is invalid.
- `404`: the property does not exist or is not published.

Soft-deleted reviews are excluded.

## Known limitations

- No sort order is set, so items can move between pages.
- Each item is the `Review` entity, including `reviewerId` even when `anonymous` is `true`.
- Reported reviews are still returned.

A separate authenticated route, `GET /api/v1/reviews/property/:propertyId`, returns the same data without checking that the property is published.

Unit tests: `src/modules/properties/properties.controller.spec.ts`.
