import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Row, toCsv } from '../../modules/analytics/utils/csv-serializer';

type ResponseFormat = 'json' | 'xml' | 'csv';

const XML_TYPES = ['application/xml', 'text/xml'];
const CSV_TYPE = 'text/csv';

/**
 * `Accept` header content negotiation (#1936). JSON stays the default; XML or
 * CSV is returned only when the client prefers it over JSON. Applies to
 * successful object/array responses. Errors, strings, buffers, streams and
 * `@Res()` handlers are left as they are.
 */
@Injectable()
export class ContentNegotiationInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const response = http.getResponse();
    const format = negotiateFormat(http.getRequest().headers?.accept);

    return next.handle().pipe(
      map((body) => {
        response.vary('Accept');

        if (
          format === 'json' ||
          !body ||
          typeof body !== 'object' ||
          Buffer.isBuffer(body) ||
          body instanceof StreamableFile
        ) {
          return body;
        }

        // Serialise exactly what the JSON response would have contained.
        const plain: unknown = JSON.parse(JSON.stringify(body));

        if (format === 'csv') {
          response.setHeader('Content-Type', 'text/csv; charset=utf-8');
          return toCsv(toRows(plain));
        }

        response.setHeader('Content-Type', 'application/xml; charset=utf-8');
        return `<?xml version="1.0" encoding="UTF-8"?>${toXml('response', plain)}`;
      }),
    );
  }
}

export function negotiateFormat(accept: unknown): ResponseFormat {
  if (typeof accept !== 'string') return 'json';

  const quality = new Map<string, number>();
  for (const part of accept.split(',')) {
    const [type, ...params] = part
      .split(';')
      .map((s) => s.trim().toLowerCase());
    const q = params.find((p) => p.startsWith('q='));
    const value = q ? Number(q.slice(2)) : 1;
    quality.set(type, Number.isFinite(value) ? value : 0);
  }

  // Browsers list application/xml in their default header; keep them on JSON.
  if (quality.has('text/html')) return 'json';

  const json =
    quality.get('application/json') ??
    quality.get('application/*') ??
    quality.get('*/*') ??
    0;
  const xml = Math.max(...XML_TYPES.map((type) => quality.get(type) ?? 0));
  const csv = quality.get(CSV_TYPE) ?? 0;

  if (csv > json && csv >= xml) return 'csv';
  if (xml > json) return 'xml';
  return 'json';
}

/** Lists and paginated envelopes give one row per item; objects give one row. */
function toRows(body: unknown): Row[] {
  const data = (body as { data?: unknown }).data;
  const items = Array.isArray(body)
    ? body
    : Array.isArray(data)
      ? data
      : [body];

  return items.map((item) => {
    const row: Row =
      item && typeof item === 'object' ? (item as Row) : { value: item };
    return Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, neutralise(value)]),
    );
  });
}

/** Stops spreadsheet applications from running a text cell as a formula. */
function neutralise(value: unknown): unknown {
  return typeof value === 'string' &&
    /^[=+\-@\t\r]/.test(value) &&
    Number.isNaN(Number(value))
    ? `'${value}`
    : value;
}

function toXml(name: string, value: unknown): string {
  // Keys that are not valid element names are carried in an attribute.
  const valid = /^[A-Za-z_][\w.-]*$/.test(name) && !/^xml/i.test(name);
  const tag = valid ? name : 'entry';
  const attribute = valid ? '' : ` key="${escapeXml(name)}"`;

  let content = '';
  if (Array.isArray(value)) {
    content = value.map((item) => toXml('item', item)).join('');
  } else if (value && typeof value === 'object') {
    content = Object.entries(value)
      .map(([key, child]) => toXml(key, child))
      .join('');
  } else if (value !== null) {
    content = escapeXml(
      typeof value === 'object'
        ? JSON.stringify(value)
        : String(value as string | number | boolean | bigint),
    );
  }

  return `<${tag}${attribute}>${content}</${tag}>`;
}

function escapeXml(text: string): string {
  return (
    text
      // Control characters that XML 1.0 does not allow.
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  );
}
