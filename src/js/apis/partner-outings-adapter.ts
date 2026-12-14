// UI ADAPTER, TO CLEAN UP: the items of GET /partner-outings as documents of the site (C2cDocument), for the maps.
//
// The API shapes them as c2c outings already (type 'o', date_start, date_end, author, a point in `geometry.geom`, no
// document_id for a partner outing: `id` and `source` tell them apart, isOtherSite). The data needs no change; what
// remains is a gap between the TypeScript types:
// - a partner author is `{name}`, while the author of an outing has a `user_id`;
// - the fields of the lists (`rating`, `areas`, `credit`, `snow`...) are not those of the outings.
// Once C2cDocument accepts them (an author without user_id, the fields of the lists as optional unknowns), this cast
// goes, and the items are documents as the API gives them.
import type { PartnerOuting } from './partner-outings-service';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';

/** A partner outing (or a c2c one of the same answer) as a document of the site: the same object, typed as one */
export const asDocument = (outing: PartnerOuting): C2cDocument => outing as unknown as C2cDocument;
