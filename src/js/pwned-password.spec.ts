import { afterEach, describe, expect, it, vi } from 'vitest';

import c2c from '@/js/apis/c2c';
import isPasswordPwned, { parseRange } from '@/js/pwned-password';

// SHA-1 of 'Password123!': 49EFE F5F70D47ADC2DB2EB397FBEF5F7BC560E29
const SUFFIX = 'F5F70D47ADC2DB2EB397FBEF5F7BC560E29';

// the answer of the API, as BaseApi's ApiData gives it: then() calls back with the response
const answer = (data?: string) => ({
  then: (success: (response: { data: string }) => void, failure: (error: unknown) => void) =>
    data === undefined ? failure(new Error('503')) : success({ data }),
});

describe('parseRange', () => {
  it('keeps the suffixes of the breached passwords, not the padding', () => {
    expect(parseRange(`${SUFFIX}:12\r\nAAAA:0\r\nbbbb:3`)).toEqual(new Set([SUFFIX, 'BBBB']));
  });
});

describe('isPasswordPwned', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends the first 5 characters of the hash only, and matches the suffix', async () => {
    const pwnedRange = vi.spyOn(c2c.userProfile, 'pwnedRange').mockReturnValue(answer(`${SUFFIX}:4`) as never);

    expect(await isPasswordPwned('Password123!')).toBe(true);
    expect(pwnedRange).toHaveBeenCalledWith('49EFE');
  });

  it('is false for a password not in the range, true or false once the range is known', async () => {
    vi.spyOn(c2c.userProfile, 'pwnedRange').mockReturnValue(answer('0000:1') as never);

    // a prefix not asked yet ('Abcdef12345!' hashes elsewhere)
    expect(await isPasswordPwned('Abcdef12345!')).toBe(false);
  });

  it('is unknown when the API does not answer, and asks again next time', async () => {
    const pwnedRange = vi.spyOn(c2c.userProfile, 'pwnedRange').mockReturnValue(answer() as never);

    expect(await isPasswordPwned('Zyxwvu98765?')).toBeUndefined();
    expect(await isPasswordPwned('Zyxwvu98765?')).toBeUndefined();
    expect(pwnedRange).toHaveBeenCalledTimes(2);
  });
});
