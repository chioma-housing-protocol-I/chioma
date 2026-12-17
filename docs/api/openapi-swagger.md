# OpenAPI / Swagger Documentation

Related issue: #1959

The backend builds an OpenAPI 3.0 document from NestJS decorators, using `@nestjs/swagger`. The setup is in `backend/src/main.ts`.

## Where to find it

| Resource          | URL (local)                              |
| ----------------- | ---------------------------------------- |
| Interactive UI    | `http://localhost:3000/api/docs`         |
| Raw JSON document | `http://localhost:3000/api/docs-json`    |

The UI keeps authorization between page reloads (`persistAuthorization`) and has a filter box. Operation IDs follow the pattern `<ControllerName>_<methodName>`.

## Documenting an endpoint

Annotate controllers and DTOs so that the generated spec stays accurate:

```ts
@ApiTags('Properties')
@Controller('properties')
export class PropertiesController {
  @Get(':id')
  @ApiOperation({ summary: 'Get a property by id' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PropertyResponseDto })
  @ApiResponse({ status: 404, description: 'Property not found' })
  findOne(@Param('id') id: string) { /* ... */ }
}
```

```ts
export class CreatePropertyDto {
  @ApiProperty({ description: 'Listing title', maxLength: 100 })
  @IsString()
  title: string;
}
```

## Checklist for new endpoints

- [ ] The controller has `@ApiTags`, and the tag is registered in `DocumentBuilder` in `main.ts`
- [ ] Every handler has `@ApiOperation` with a `summary`
- [ ] Success and error responses are declared with `@ApiResponse`
- [ ] Every DTO property has `@ApiProperty` or `@ApiPropertyOptional`
- [ ] Protected routes declare `@ApiBearerAuth()`

## Exporting the spec

When the backend is running, save the spec for client generation or contract tests:

```bash
curl -s http://localhost:3000/api/docs-json -o openapi.json
```
