import { Params, ParamMap } from '@angular/router';
import { ApiError } from '../../core/api-error';
import { Asset } from '../../data-access/api/models/asset';
import { PayinStatus } from '../../data-access/api/models/payin-status';
import { PAYIN_STATUS } from '../../data-access/api/models/payin-status-array';
import { ListPayins$Params } from '../../data-access/api/fn/payins/list-payins';

/** The filters as they are in the form and in the URL. An empty text does not filter. */
export interface PayinFilters {
  status: PayinStatus | '';
  asset: string;
  network: string;
  /** Days of the browser, such as `2026-12-30`, both included. */
  from: string;
  to: string;
  q: string;
}

/** The filters and the page: everything that decides which orders are shown. */
export interface PayinQuery {
  filters: PayinFilters;
  /** The order that marks the position. At most one of them. */
  after: string;
  before: string;
}

export const NO_FILTERS: PayinFilters = {
  status: '',
  asset: '',
  network: '',
  from: '',
  to: '',
  q: '',
};

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const PAYIN_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Reads the URL. An invalid value is ignored, because anyone can write there. Without a catalog the
 * asset and the network cannot be checked, so they stay and the BFF decides.
 */
export function parsePayinQuery(url: ParamMap, catalog: readonly Asset[] | null): PayinQuery {
  const read = (name: string, isValid: (value: string) => boolean) => {
    const value = url.get(name)?.trim() ?? '';
    return isValid(value) ? value : '';
  };
  const isAsset = (value: string) => !catalog || catalog.some(({ asset }) => asset === value);
  const isNetwork = (value: string) => !catalog || networksOf(catalog).includes(value);
  const isPayinId = (value: string) => PAYIN_ID.test(value);
  const after = read('after', isPayinId);

  return {
    filters: {
      status: PAYIN_STATUS.find((status) => status === url.get('status')) ?? '',
      asset: read('asset', isAsset),
      network: read('network', isNetwork),
      from: read('from', isDay),
      to: read('to', isDay),
      q: read('q', () => true),
    },
    after,
    before: after ? '' : read('before', isPayinId),
  };
}

/** The filters for the URL of the first page. */
export function toUrlParams(filters: PayinFilters): Params {
  return withoutEmpty({ ...filters, q: filters.q.trim() });
}

/** The query for the BFF: the days become instants, with the end excluded. */
export function toApiQuery({ filters, after, before }: PayinQuery): ListPayins$Params {
  const { from, to, ...others } = filters;
  return withoutEmpty({
    ...others,
    created_from: from && startOfDay(from),
    created_to: to && startOfDay(to, 1),
    after,
    before,
  });
}

/** Days are compared as text: their format sorts them by date. */
export function hasInvalidRange({ from, to }: PayinFilters): boolean {
  return from !== '' && to !== '' && from > to;
}

export function hasFilters(filters: PayinFilters): boolean {
  return Object.values(filters).some((value) => value !== '');
}

/** Whether it asks for a page by position, and not for the first one. */
export function isPositioned({ after, before }: PayinQuery): boolean {
  return after !== '' || before !== '';
}

/** Whether the BFF rejected the order that marks the page. */
export function isUnknownPosition({ fieldErrors }: ApiError): boolean {
  return fieldErrors.some(({ field }) => field === 'after' || field === 'before');
}

/** Every network of the catalog, once. */
export function networksOf(catalog: readonly Asset[]): string[] {
  return [...new Set(catalog.flatMap(({ networks }) => networks.map(({ network }) => network)))];
}

/** When a day starts in the time zone of the browser. */
function startOfDay(day: string, daysLater = 0): string {
  const [, year, month, date] = DAY.exec(day)!.map(Number);
  // Adding a day here, and not 24 hours, is right also when the clocks change.
  return new Date(year, month - 1, date + daysLater).toISOString();
}

/** `Date` turns February 31 into March 3, so the parts must come back the same. */
function isDay(value: string): boolean {
  const parts = DAY.exec(value)?.map(Number);
  if (!parts) {
    return false;
  }
  const [, year, month, date] = parts;
  const day = new Date(year, month - 1, date);
  return day.getFullYear() === year && day.getMonth() === month - 1 && day.getDate() === date;
}

function withoutEmpty(params: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== ''));
}
