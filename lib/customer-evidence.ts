import {criteria} from './criteria';
export const CUSTOMER_EVIDENCE = 'Customer evidence';
export const DEFAULT_CUSTOMER_WEIGHT = 10;
export const CUSTOMER_POINTS_CAP = 9;

export const evidenceLevels = [
  '0 · No described implementation',
  '1 · Specific pilot or deployment',
  '2 · Production with documented scope or operational change',
  '3 · Production outcome with a baseline or comparison period',
];

export type CustomerEvidence = {
  customer: string;
  deployment: string;
  product: string;
  stage: 'Unknown' | 'Pilot' | 'Production';
  outcome: string;
  reporter: string;
  scores: {category: string; statement: string; points: number}[];
};

export const blankCustomerEvidence = (): CustomerEvidence => ({
  customer: '', deployment: '', product: '', stage: 'Unknown', outcome: '', reporter: '', scores: [],
});

export function validCustomerEvidence(value: unknown): value is CustomerEvidence {
  if (!value || typeof value !== 'object') return false;
  const entry = value as CustomerEvidence;
  return [entry.customer, entry.deployment, entry.product, entry.reporter].every(
    field => typeof field === 'string' && field.trim().length > 0,
  ) && typeof entry.outcome === 'string' && ['Unknown', 'Pilot', 'Production'].includes(entry.stage)
    && Array.isArray(entry.scores) && entry.scores.length <= criteria.length * 3 && entry.scores.every(score =>
      score && typeof score.category === 'string' && typeof score.statement === 'string'
      && !!score.statement.trim() && Number.isInteger(score.points) && score.points >= 0
      && score.points <= (entry.stage === 'Production' ? 3 : 1)
      && (score.points !== 3 || !!entry.outcome.trim()));
}

export const evidenceTextKey = (value: string) =>
  value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
