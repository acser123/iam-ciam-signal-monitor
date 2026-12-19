import {criteria} from './criteria';
import {CUSTOMER_EVIDENCE, evidenceTextKey} from './customer-evidence';

export type SignalTrendLink = {category: string; statement: string};

export function validSignalTrendLinks(value: unknown): value is SignalTrendLink[] {
  return Array.isArray(value) && value.length <= criteria.length * 3 && value.every(link =>
    link && criteria.includes(link.category) && typeof link.statement === 'string'
    && link.statement.trim().length > 0 && link.statement.length <= 2000);
}

export function matchesSignalTrend(link: SignalTrendLink, category: string, statement: string) {
  return link.category === category && evidenceTextKey(link.statement) === evidenceTextKey(statement);
}

export function linkedSignalIds(
  records: {id: string; type?: string; flag?: string; trendLinks?: unknown}[],
  category: string,
  statement: string,
  snapshotIds: string[],
) {
  const ids = new Set(snapshotIds);
  for (const record of records) {
    if (record.flag !== 'Signal' || record.type === CUSTOMER_EVIDENCE) continue;
    if (validSignalTrendLinks(record.trendLinks) &&
        record.trendLinks.some(link => matchesSignalTrend(link, category, statement))) {
      ids.add(record.id);
    }
  }
  return [...ids];
}
