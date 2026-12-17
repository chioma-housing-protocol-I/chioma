# Interactive API documentation (#1937)

Swagger UI is served at `/api/docs`. The OpenAPI document is built at startup in `src/main.ts` with `@nestjs/swagger`.

## Documenting an endpoint

The document is generated from decorators and DTO classes. Code comments are not read, because the `@nestjs/swagger` CLI plugin is not enabled in `nest-cli.json`.

| Decorator | Purpose |
| --- | --- |
| `@ApiTags` | Group a controller |
| `@ApiOperation` | Summary and description |
| `@ApiParam`, `@ApiQuery` | Parameters |
| `@ApiResponse`, `@ApiPaginatedResponse` | Responses |
| `@ApiProperty`, `@ApiPropertyOptional` | DTO and entity fields |
| `@ApiBearerAuth('JWT-auth')` | Mark a route as needing a JWT |

## Using the UI

Click **Authorize** and paste a JWT access token. The token is kept across page reloads.

The server URL shown in the UI comes from `API_BASE_URL` (default `http://localhost:5000`).
