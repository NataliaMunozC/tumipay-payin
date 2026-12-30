import { convertToParamMap, Params } from '@angular/router';
import { Asset } from '../../data-access/api/models/asset';
import {
  hasInvalidRange,
  NO_FILTERS,
  parsePayinQuery,
  toApiQuery,
  toUrlParams,
} from './payin-query';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const pair = (network: string) => ({
  network,
  decimals: 6,
  required_confirmations: 5,
});
const CATALOG: Asset[] = [
  { asset: 'USDC', networks: [pair('ETHEREUM'), pair('POLYGON')] },
  { asset: 'USDT', networks: [pair('POLYGON')] },
];

const parse = (params: Params, catalog: Asset[] | null = CATALOG) =>
  parsePayinQuery(convertToParamMap(params), catalog);

describe('payin query', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('[F3 3.3] the filters go to the URL and come back the same', () => {
    const filters = {
      status: 'SETTLED',
      asset: 'USDC',
      network: 'POLYGON',
      from: '2026-12-01',
      to: '2026-12-30',
      q: 'order 1',
    } as const;

    const params = toUrlParams(filters);

    expect(params).toEqual(filters);
    expect(parse(params).filters).toEqual(filters);
    expect(toUrlParams(NO_FILTERS)).toEqual({});
    expect(parse({}).filters).toEqual(NO_FILTERS);
  });

  it.each([
    ['status', 'UNKNOWN'],
    ['asset', 'BTC'],
    ['network', 'STELLAR'],
    ['from', '2026-02-31'],
    ['to', '30/12/2026'],
    ['after', 'abc'],
  ])('[F3 3.7] ignores an invalid %s and keeps the others', (name, value) => {
    const query = parse({ q: 'order-1', status: 'SETTLED', [name]: value });

    expect(toApiQuery(query)).toEqual(
      name === 'status' ? { q: 'order-1' } : { q: 'order-1', status: 'SETTLED' },
    );
  });

  it('[F3 3.7] without a catalog, the BFF is the one that checks the asset and the network', () => {
    expect(toApiQuery(parse({ asset: 'BTC', network: 'STELLAR' }, null))).toEqual({
      asset: 'BTC',
      network: 'STELLAR',
    });
  });

  it('[F3 2.3] reads the position of the page, and only one', () => {
    expect(toApiQuery(parse({ after: ID }))).toEqual({ after: ID });
    expect(toApiQuery(parse({ before: ID }))).toEqual({ before: ID });
    expect(toApiQuery(parse({ after: ID, before: ID }))).toEqual({ after: ID });
  });

  it('[F3 3.2] the spaces around the search do not count', () => {
    expect(parse({ q: '  order-1 ' }).filters.q).toBe('order-1');
  });

  it('[F3 3.5] a day in Bogotá includes an order created at 8 pm, already the next day in UTC', () => {
    vi.stubEnv('TZ', 'America/Bogota');
    // Without this, the test would prove nothing on a machine that ignores the zone.
    expect(new Date(2026, 11, 30).getTimezoneOffset()).toBe(300);

    const { created_from, created_to } = toApiQuery(
      parse({ from: '2026-12-30', to: '2026-12-30' }),
    );

    expect(created_from).toBe('2026-12-30T05:00:00.000Z');
    expect(created_to).toBe('2026-12-31T05:00:00.000Z');
    const createdAt = Date.parse('2026-12-31T01:00:00Z');
    expect(createdAt).toBeGreaterThanOrEqual(Date.parse(created_from!));
    expect(createdAt).toBeLessThan(Date.parse(created_to!));
  });

  it('[F3 3.5] a day of 23 hours ends when the next one starts', () => {
    vi.stubEnv('TZ', 'America/New_York');

    const { created_from, created_to } = toApiQuery(
      parse({ from: '2026-03-08', to: '2026-03-08' }),
    );

    expect(created_from).toBe('2026-03-08T05:00:00.000Z');
    expect(created_to).toBe('2026-03-09T04:00:00.000Z');
  });

  it('[F3 3.6] a range is invalid only if it starts after its end', () => {
    const range = (from: string, to: string) => hasInvalidRange({ ...NO_FILTERS, from, to });

    expect(range('2026-12-31', '2026-12-30')).toBe(true);
    expect(range('2026-12-30', '2026-12-30')).toBe(false);
    expect(range('2026-12-30', '')).toBe(false);
    expect(range('', '2026-12-30')).toBe(false);
  });
});
