import { createBudgetedGame, readBytes, type StudentGame } from 'crypto-lab-hidden-bit/experiments';

import { expandKey, KEY_BYTES, SCHEDULE_BYTES } from '../cold/aes-schedule';
import { cryptoRandom, decaySchedule, type Random } from '../cold/decay';

export const CHALLENGE_DECAY = { d0: 0.2, d1: 0 } as const;
export const CHALLENGE_QUERY_BUDGET = 1;

/** What the student reads after each game. python/oracle.py uses the same words. */
export const RESULT_TEXT = {
  wonTitle: 'AES-128 key recovered',
  lostTitle: 'Candidate key rejected',
  won: "Your key is exactly this game's hidden key, and its full expansion has every 1 bit that survived in the damaged image.",
  contradicts:
    'Your key is wrong: its expanded key has a 0 bit where the damaged image still shows a 1, and decay never turns a 0 into a 1.',
  fitsButWrong: "Your key fits the damaged image, but it is not this game's hidden key.",
} as const;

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

/** How a value that is neither bytes nor a list looks to a Python student. */
function pythonKind(raw: unknown): string {
  if (typeof raw === 'boolean') return 'True or False';
  if (typeof raw === 'string') return 'text (a str)';
  if (typeof raw === 'number') return 'a number';
  if (raw && typeof raw === 'object') return 'a dict';
  return typeof raw;
}

/** The answer: bytes, or a list of 16 whole numbers from 0 to 255. */
export function parseRecoveredKey(raw: unknown): Uint8Array {
  if (!(raw instanceof Uint8Array) && !Array.isArray(raw)) {
    throw new Error(`recover(oracle) must return ${KEY_BYTES} bytes, for example bytes(16), but it returned ${pythonKind(raw)}.`);
  }
  return readBytes(raw, 'recover(oracle)', { exact: KEY_BYTES });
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
    parseResult: parseRecoveredKey,
    judge(candidate) {
      const schedule = expandKey(candidate);
      const consistent = scheduleContainsImage(schedule, image);
      const exact = equalBytes(candidate, key);
      const won = consistent && exact;
      return {
        won,
        title: won ? RESULT_TEXT.wonTitle : RESULT_TEXT.lostTitle,
        detail: won ? RESULT_TEXT.won : !consistent ? RESULT_TEXT.contradicts : RESULT_TEXT.fitsButWrong,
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
