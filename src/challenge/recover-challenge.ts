import { createBudgetedGame, readBytes, type StudentGame } from 'crypto-lab-hidden-bit/experiments';

import { expandKey, KEY_BYTES, SCHEDULE_BYTES } from '../cold/aes-schedule';
import { cryptoRandom, decaySchedule, type Random } from '../cold/decay';

export const CHALLENGE_DECAY = { d0: 0.2, d1: 0 } as const;
export const CHALLENGE_QUERY_BUDGET = 1;

export interface RecoverPlatform {
  randomBytes(length: number): Uint8Array;
  random: Random;
}

const browserRandom = cryptoRandom();
const webPlatform: RecoverPlatform = {
  randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
  random: browserRandom,
};

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

/** Every image one-bit must also be set in a candidate schedule. With d1 = 0,
 * a surviving one cannot have appeared from a stored zero. */
export function scheduleContainsImage(candidate: Uint8Array, image: Uint8Array): boolean {
  if (candidate.length !== SCHEDULE_BYTES || image.length !== SCHEDULE_BYTES) {
    throw new RangeError(`the consistency check needs two ${SCHEDULE_BYTES}-byte schedules`);
  }
  let violation = 0;
  for (let index = 0; index < SCHEDULE_BYTES; index += 1) {
    violation |= image[index] & ~candidate[index] & 0xff;
  }
  return violation === 0;
}

/** A fresh one-way cold-boot recovery game. The student sees one copied image,
 * never the key, schedule, decay draws, or the lab's existing reconstruction. */
export function createRecoverChallenge(platform: RecoverPlatform = webPlatform): StudentGame<Uint8Array> {
  const key = platform.randomBytes(KEY_BYTES);
  if (!(key instanceof Uint8Array) || key.length !== KEY_BYTES) {
    throw new Error(`Random source returned an invalid ${KEY_BYTES}-byte key.`);
  }
  const image = decaySchedule(expandKey(key), CHALLENGE_DECAY, platform.random);

  return createBudgetedGame({
    budget: CHALLENGE_QUERY_BUDGET,
    methods: {
      image: {
        counted: true,
        run: () => image.slice(),
      },
    },
    parseResult(raw) {
      return readBytes(raw, 'recover(oracle)', { exact: KEY_BYTES });
    },
    judge(candidate) {
      const schedule = expandKey(candidate);
      const consistent = scheduleContainsImage(schedule, image);
      const exact = equalBytes(candidate, key);
      const won = consistent && exact;
      return {
        won,
        title: won ? 'AES-128 key recovered' : 'Candidate key rejected',
        detail: won
          ? 'The returned key exactly matches this trial’s fresh key, and its full expansion contains every one-bit that survived in the damaged image.'
          : !consistent
            ? 'The returned key expands to a schedule that contradicts at least one surviving image one-bit.'
            : 'The expansion is compatible with the damaged image, but the returned key is not the fresh hidden key.',
        record: {
          exact_match: exact,
          full_schedule_consistent: consistent,
          image_bytes: SCHEDULE_BYTES,
          key_bytes: KEY_BYTES,
          decay_d0: CHALLENGE_DECAY.d0,
          decay_d1: CHALLENGE_DECAY.d1,
          image_calls: CHALLENGE_QUERY_BUDGET,
        },
      };
    },
  });
}
