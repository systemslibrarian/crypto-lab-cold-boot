import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { expandKey, fromHex } from '../cold/aes-schedule';
import { seededRandom } from '../cold/decay';
import {
  CHALLENGE_DECAY,
  CHALLENGE_QUERY_BUDGET,
  createRecoverChallenge,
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
    const snapshot = first.slice();
    first.fill(0xff);
    expect(snapshot).not.toEqual(first);

    const outcome = await game.finish(game.parseResult(KEY));
    expect(outcome.won).toBe(true);
    expect(outcome.record).toMatchObject({ exact_match: true, full_schedule_consistent: true });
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
    expect(outcome.record).toMatchObject({ exact_match: false, full_schedule_consistent: true });
  });

  it('rejects a key whose expansion contradicts a surviving one-bit', async () => {
    const game = createRecoverChallenge(platform(7));
    await game.oracles.image(undefined);
    const outcome = await game.finish(game.parseResult(new Uint8Array(16)));
    expect(outcome.won).toBe(false);
    expect(outcome.record).toMatchObject({ exact_match: false, full_schedule_consistent: false });
  });

  it('rejects malformed return types and lengths with the actual cause', () => {
    const game = createRecoverChallenge(platform());
    expect(() => game.parseResult('00')).toThrow(/byte array/);
    expect(() => game.parseResult(new Uint8Array(15))).toThrow(/exactly 16 bytes/);
    expect(() => game.parseResult(new Uint8Array(17))).toThrow(/exactly 16 bytes/);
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
