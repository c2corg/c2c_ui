// @vitest-environment node
import 'fake-indexeddb/auto';
import { clear, get, set } from 'idb-keyval';
import { beforeEach, describe, expect, it } from 'vitest';

import { AUTOSAVE_HOURS, autosaveKey, pruneAutosaves, readAutosave, writeAutosave } from './edit-autosave';

const HOUR = 3600 * 1000;
const copy = (savedAt: number) => ({ savedAt, version: 3, document: { document_id: 1, version: 3 } });

describe('the copies of the edit forms', () => {
  beforeEach(async () => {
    await clear();
  });

  it('are kept per user, document and language', () => {
    expect(autosaveKey(7, 'route', '12', 'fr')).toBe('autosave:7:route:12:fr');
    expect(autosaveKey(7, 'outing', 'new', 'fr')).not.toBe(autosaveKey(8, 'outing', 'new', 'fr'));
  });

  it('are read back for a day, then forgotten', async () => {
    const now = Date.now();
    await writeAutosave('autosave:7:route:12:fr', copy(now - (AUTOSAVE_HOURS - 1) * HOUR));
    expect(await readAutosave('autosave:7:route:12:fr', now)).toMatchObject({ version: 3 });

    expect(await readAutosave('autosave:7:route:12:fr', now + 2 * HOUR)).toBeNull();
    expect(await get('autosave:7:route:12:fr')).toBeUndefined();
  });

  it('of yesterday are removed for every document, the other data of the device kept', async () => {
    const now = Date.now();
    await writeAutosave('autosave:7:route:12:fr', copy(now - 25 * HOUR));
    await writeAutosave('autosave:7:waypoint:3:fr', copy(now - HOUR));
    await set('queue:pending-outings', []);

    await pruneAutosaves(now);

    expect(await get('autosave:7:route:12:fr')).toBeUndefined();
    expect(await get('autosave:7:waypoint:3:fr')).toBeDefined();
    expect(await get('queue:pending-outings')).toEqual([]);
  });
});
