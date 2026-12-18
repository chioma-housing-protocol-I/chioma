# Response field filtering with `?fields=` (#1942)

`FieldFilteringInterceptor` (`src/common/interceptors/field-filtering.interceptor.ts`) is registered globally in `app.module.ts`.

```
GET /api/v1/properties?fields=id,title
```

## Behaviour

| Response shape | Result |
| --- | --- |
| Single object | Only the requested keys |
| Array | Each item is filtered |
| `{ data: [...], ... }` | Items in `data` are filtered; the other envelope keys are kept |
| `null` or a primitive | Unchanged |

- Names are comma separated; surrounding spaces and empty entries are ignored.
- An unknown name is ignored. If no name matches, each item becomes `{}`.
- An empty or missing `fields` returns the full response. So does a repeated parameter (`?fields=a&fields=b`), because it is not a string.

## Limitations

- Top-level keys only. `owner.name` is not supported; request `owner` instead.
- Filtering happens after the handler has run, so it reduces payload size but not database work.
- It selects from what the endpoint already returns. It is not an access control.

Unit tests: `src/common/interceptors/field-filtering.interceptor.spec.ts`.
