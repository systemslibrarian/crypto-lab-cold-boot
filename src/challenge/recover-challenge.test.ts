import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { expandKey, fromHex, POPCOUNT } from '../cold/aes-schedule';
import { damageBetween, seededRandom } from '../cold/decay';
import { reconstruct } from '../cold/reconstruct';
import {
  CHALLENGE_DECAY,
  CHALLENGE_QUERY_BUDGET,
  createRecoverChallenge,
  parseRecoveredKey,
  RESULT_TEXT,
  scheduleContainsImage,
  type RecoverPlatform,
} from './recover-challenge';

const KEY = fromHex('000102030405060708090a0b0c0d0e0f');

function platform(seed = 0x434f4c44): RecoverPlatform {
  return { randomBytes: () => KEY.slice(), random: seededRandom(seed) };
}

describe('Cold Boot recovery Challenge contract', () => {
  it('pins the one-way twenty-percent model and one-image budget', () => {
    expect(CHALLENGE_DECAY).toEqual({ d0: 0.2, d1: 0 });
    expect(CHALLENGE_QUERY_BUDGET).toBe(1);
  });

  it('returns a copied 176-byte image and accepts only the exact key', async () => {
    const game = createRecoverChallenge(platform());
    const first = (await game.oracles.image(undefined)) as Uint8Array;
    expect(first).toHaveLength(176);
    // Writing into the returned copy must not change the image the game judges with.
    first.fill(0xff);

    const outcome = await game.finish(game.parseResult(KEY));
    expect(outcome.won).toBe(true);
    expect(outcome.title).toBe(RESULT_TEXT.wonTitle);
    expect(outcome.detail).toBe(RESULT_TEXT.won);
    expect(outcome.record).toMatchObject({ exact_match: true, full_schedule_consistent: true });
  });

  it('a default game draws a fresh crypto key and decays about 20% of its 1 bits', async () => {
    const keys: string[] = [];
    for (let round = 0; round < 2; round += 1) {
      const game = createRecoverChallenge();
      const image = (await game.oracles.image(undefined)) as Uint8Array;
      // The lab's own reconstruction finds the key from the image alone.
      const found = reconstruct(image, CHALLENGE_DECAY);
      expect(found.key).not.toBeNull();
      const key = found.key!;
      const damage = damageBetween(expandKey(key), image);
      const ones = expandKey(key).reduce((sum, byte) => sum + POPCOUNT[byte], 0);
      expect(damage.wrongWayBits).toBe(0);
      expect(damage.lostBits / ones).toBeGreaterThan(0.1);
      expect(damage.lostBits / ones).toBeLessThan(0.3);
      const outcome = await game.finish(game.parseResult(key));
      expect(outcome.won).toBe(true);
      keys.push(Buffer.from(key).toString('hex'));
    }
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('the control that returns the first 16 image bytes unchanged loses', async () => {
    const game = createRecoverChallenge(platform());
    const image = (await game.oracles.image(undefined)) as Uint8Array;
    const prefix = image.slice(0, 16);
    expect(prefix).not.toEqual(KEY);
    const outcome = await game.finish(game.parseResult(prefix));
    expect(outcome.won).toBe(false);
    expect(outcome.title).toBe(RESULT_TEXT.lostTitle);
  });

  it('reproduces the shared oracle fixture independently of the Python kit', async () => {
    const fixture = JSON.parse(
      readFileSync(new URL('../../python/fixtures/recovery-vector.json', import.meta.url), 'utf8'),
    ) as { seed_u32: number; image_hex: string };
    const game = createRecoverChallenge(platform(fixture.seed_u32));
    const image = (await game.oracles.image(undefined)) as Uint8Array;
    expect(Buffer.from(image).toString('hex')).toBe(fixture.image_hex);
  });

  it('fails closed on a wrong key even when an all-zero image is compatible', async () => {
    const allZeroPlatform: RecoverPlatform = { randomBytes: () => KEY.slice(), random: () => 0 };
    const game = createRecoverChallenge(allZeroPlatform);
    const image = (await game.oracles.image(undefined)) as Uint8Array;
    expect(image.every((byte) => byte === 0)).toBe(true);
    const outcome = await game.finish(game.parseResult(new Uint8Array(16)));
    expect(outcome.won).toBe(false);
    expect(outcome.title).toBe(RESULT_TEXT.lostTitle);
    expect(outcome.detail).toBe(RESULT_TEXT.fitsButWrong);
    expect(outcome.record).toMatchObject({ exact_match: false, full_schedule_consistent: true });
  });

  it('rejects a key whose expansion contradicts a surviving one-bit', async () => {
    const game = createRecoverChallenge(platform(7));
    await game.oracles.image(undefined);
    const outcome = await game.finish(game.parseResult(new Uint8Array(16)));
    expect(outcome.won).toBe(false);
    expect(outcome.title).toBe(RESULT_TEXT.lostTitle);
    expect(outcome.detail).toBe(RESULT_TEXT.contradicts);
    expect(outcome.record).toMatchObject({ exact_match: false, full_schedule_consistent: false });
  });

  it('rejects malformed return types and lengths with the actual cause', () => {
    const game = createRecoverChallenge(platform());
    expect(game.parseResult).toBe(parseRecoveredKey);
    const wrongType = (kind: string) =>
      `recover(oracle) must return 16 bytes, for example bytes(16), but it returned ${kind}.`;
    expect(() => game.parseResult('00')).toThrow(wrongType('text (a str)'));
    expect(() => game.parseResult(7)).toThrow(wrongType('a number'));
    expect(() => game.parseResult(true)).toThrow(wrongType('True or False'));
    expect(() => game.parseResult({ key: KEY })).toThrow(wrongType('a dict'));
    expect(() => game.parseResult(new Uint8Array(15))).toThrow(
      'Wrong length: recover(oracle) must be exactly 16 bytes (1 block), but you sent 15.',
    );
    expect(() => game.parseResult(new Uint8Array(17))).toThrow(/exactly 16 bytes.*you sent 17/);
    expect(() => game.parseResult([...new Array(15).fill(0), true])).toThrow(
      'recover(oracle): byte 15 is not a whole number from 0 to 255.',
    );
    expect(() => game.parseResult([...new Array(15).fill(0), 256])).toThrow(/byte 15 is not a whole number/);
    expect(() => game.parseResult([...new Array(15).fill(0), 1.5])).toThrow(/byte 15 is not a whole number/);
    // A Python list of 16 whole numbers is accepted, as in the kit.
    expect(game.parseResult([...KEY])).toEqual(KEY);
  });

  it('enforces one image call and ends the game on an over-budget query', async () => {
    const game = createRecoverChallenge(platform());
    await game.oracles.image(undefined);
    await expect(game.oracles.image(undefined)).rejects.toThrow(/Over budget.*1 oracle call.*oracle\.image/s);
    await expect(game.finish(KEY)).rejects.toThrow(/ended/);
  });

  it('checks all 176 bytes rather than only the sixteen key bytes', () => {
    const schedule = expandKey(KEY);
    const image = schedule.slice();
    expect(scheduleContainsImage(schedule, image)).toBe(true);
    const index = schedule.findIndex((byte, position) => position >= 16 && byte !== 0xff);
    const absent = (~schedule[index] & 0xff) & -(~schedule[index] & 0xff);
    image[index] |= absent;
    expect(scheduleContainsImage(schedule, image)).toBe(false);
  });

  it('rejects invalid platform key material', () => {
    expect(() => createRecoverChallenge({ randomBytes: () => new Uint8Array(15), random: () => 0.5 })).toThrow(
      /invalid 16-byte key/,
    );
  });
});
