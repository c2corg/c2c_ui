import type { C2cDocument } from '@/js/vue-plugins/document-utils';

/**
 * The difficulty of a route, short enough for one line of a search result: for each activity, its difficulty only,
 * without engagement, risk, equipment or exposition. The full ratings are on the route page (DocumentRatingValues.vue).
 * e.g. "D 6b+>6a", "3.1 / S3 T5", "ED5 8a+>7a A0+"
 */
export function shortRating(document: C2cDocument): string {
  const parts: unknown[] = [document.global_rating, document.via_ferrata_rating];

  // rock: the hardest move, and the hardest one that can't be avoided (6c>5a); a boulder's grade is in upper case
  const free =
    document.climbing_outdoor_type === 'bloc' ? document.rock_free_rating?.toUpperCase() : document.rock_free_rating;
  // 4b>4b is shown as 4b: the full ratings, on the route page, keep it
  const required = document.rock_required_rating === document.rock_free_rating ? null : document.rock_required_rating;
  if (free || required) {
    parts.push(`${free ?? ''}${required ? `>${required}` : ''}`);
  }

  parts.push(document.aid_rating, document.ice_rating, document.mixed_rating);

  // ski: the technical ratings (Toponeige / Labande), the one there is, else the global Labande rating
  const ski = [document.ski_rating, document.labande_ski_rating].filter(Boolean);
  parts.push(ski.length ? ski.join(' / ') : document.labande_global_rating);

  parts.push(document.snowshoe_rating, document.hiking_rating, document.mtb_up_rating, document.mtb_down_rating);

  return parts.filter(Boolean).join(' ');
}
