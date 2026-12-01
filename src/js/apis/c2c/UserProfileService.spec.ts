import type { AxiosAdapter } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CamptocampApi } from '@/js/apis/c2c';

const ANSWER = {
  token: 'token',
  expire: 0,
  id: 1,
  username: 'user',
  name: 'User',
  forum_username: 'user',
  lang: 'fr',
  roles: [],
};

// the body of the login request
async function loginPayload(): Promise<Record<string, unknown>> {
  const c2c = new CamptocampApi();
  let sent: unknown;
  c2c.axios.defaults.adapter = ((config) => {
    sent = config.data;
    return Promise.resolve({ data: ANSWER, status: 200, statusText: 'OK', headers: {}, config });
  }) as AxiosAdapter;
  await c2c.userProfile.login('user', 'password', true);
  return JSON.parse(String(sent)) as Record<string, unknown>;
}

// jsdom has no matchMedia
function displayMode(standalone: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: standalone && query === '(display-mode: standalone)' }));
}

describe('login', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tells the API when it runs in the installed app', async () => {
    displayMode(true);
    expect(await loginPayload()).toMatchObject({ username: 'user', installed: true });
  });

  it('tells the API when it runs in a browser tab', async () => {
    displayMode(false);
    expect(await loginPayload()).toMatchObject({ username: 'user', installed: false });
  });
});
