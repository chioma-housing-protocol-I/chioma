import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from '../constants/business-rules.constants';
import { PaginationQueryDto } from './pagination-query.dto';

describe('PaginationQueryDto (#1956)', () => {
  const parse = (query: Record<string, string>) =>
    plainToInstance(PaginationQueryDto, query);

  const invalidFields = async (query: Record<string, string>) =>
    (await validate(parse(query))).map((error) => error.property);

  it('applies the defaults when nothing is supplied', () => {
    expect(parse({})).toMatchObject({ page: 1, limit: DEFAULT_PAGE_SIZE });
  });

  it('converts query strings to numbers', async () => {
    const query = { page: '3', limit: String(MAX_PAGE_SIZE) };

    expect(parse(query)).toMatchObject({ page: 3, limit: MAX_PAGE_SIZE });
    await expect(invalidFields(query)).resolves.toEqual([]);
  });

  it.each([
    ['page', '0'],
    ['page', '1.5'],
    ['limit', '0'],
    ['limit', String(MAX_PAGE_SIZE + 1)],
    ['limit', 'abc'],
  ])('rejects %s=%s', async (field, value) => {
    await expect(invalidFields({ [field]: value })).resolves.toEqual([field]);
  });
});
