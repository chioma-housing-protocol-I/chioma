import { CallHandler, ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import {
  ContentNegotiationInterceptor,
  negotiateFormat,
} from './content-negotiation.interceptor';

describe('ContentNegotiationInterceptor (#1936)', () => {
  const interceptor = new ContentNegotiationInterceptor();

  function run(accept: string, body: unknown) {
    const response = { vary: jest.fn(), setHeader: jest.fn() };
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => ({ headers: { accept } }),
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    const handler: CallHandler = { handle: () => of(body) };

    return firstValueFrom(interceptor.intercept(context, handler));
  }

  it.each([
    ['*/*', 'json'],
    ['application/json', 'json'],
    ['text/csv', 'csv'],
    ['application/xml', 'xml'],
    ['text/csv;q=0.5, application/json', 'json'],
    ['text/html,application/xml;q=0.9,*/*;q=0.8', 'json'],
  ])('negotiates %s as %s', (accept, expected) => {
    expect(negotiateFormat(accept)).toBe(expected);
  });

  it('returns JSON responses unchanged', async () => {
    const body = { id: '1' };

    await expect(run('application/json', body)).resolves.toBe(body);
  });

  it('writes one CSV row per item of a paginated envelope', async () => {
    const body = { data: [{ id: '1', title: '=SUM(A1)' }], total: 1 };

    await expect(run('text/csv', body)).resolves.toBe(
      "id,title\r\n1,'=SUM(A1)",
    );
  });

  it('escapes XML content and invalid element names', async () => {
    await expect(run('application/xml', { 'a b': '<x>' })).resolves.toBe(
      '<?xml version="1.0" encoding="UTF-8"?><response><entry key="a b">&lt;x&gt;</entry></response>',
    );
  });

  it('writes XML list entries as item elements', async () => {
    await expect(run('text/xml', [{ id: '1' }, { id: '2' }])).resolves.toBe(
      '<?xml version="1.0" encoding="UTF-8"?><response><item><id>1</id></item><item><id>2</id></item></response>',
    );
  });

  it('leaves string responses unconverted', async () => {
    await expect(run('text/csv', 'ok')).resolves.toBe('ok');
  });
});
