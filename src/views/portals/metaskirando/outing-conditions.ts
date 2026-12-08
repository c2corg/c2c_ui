import type { PartnerOuting } from '@/js/apis/partner-outings-service';

export type OutingConditions = {
  // without the "…" of the API
  text: string;
  // cut by the API: the rest is on the page of the outing
  truncated: boolean;
};

/** The conditions of an outing of c2c, null when it has none (the outings of the other sites have none) */
export function outingConditions(outing: PartnerOuting): OutingConditions | null {
  if (outing.source !== 'c2c') {
    return null;
  }
  const conditions = outing.conditions?.trim();
  if (!conditions) {
    return null;
  }
  const truncated = conditions.endsWith('…');
  return { text: truncated ? conditions.slice(0, -1).trimEnd() : conditions, truncated };
}
