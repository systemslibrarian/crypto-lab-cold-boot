import 'crypto-lab-hidden-bit/experiments/style.css';
import { mountStudentWorkspace, type StudentExercise, type StudentWorkspace } from 'crypto-lab-hidden-bit/experiments';

import starter from '../python/starters/recover.py?raw';
import solution from '../python/solutions/schedule_recover.py?raw';
import { createRecoverChallenge } from './challenge/recover-challenge';
import { withReading } from './reading';

export const PYTHON_STARTER = starter;
export const PYTHON_SCHEDULE_RECOVERY = solution;

const exercise: StudentExercise<Uint8Array> = {
  id: 'cold-boot-key-recovery',
  label: 'Recover the key from one damaged schedule',
  description:
    'Use the redundancy of an AES-128 key schedule to recover the exact master key from a one-way decayed 176-byte image.',
  inputHint: 'Return exactly 16 bytes: the AES-128 master key in its stored byte order.',
  apiHint:
    'def recover(oracle) calls image() once to receive 176 bytes. Return exactly 16 key bytes. The checker expands them and checks all 176 image bytes before exact key equality.',
  metric: {
    kind: 'recovery',
    explanation:
      'Recovery success is the fraction of fresh keys whose exact 16 bytes are returned and whose full expansion is compatible with every surviving image one-bit. A uniformly random key succeeds with probability 2^-128.',
  },
  card: withReading('challenge', {
    construction:
      'A fresh uniform AES-128 key, its FIPS 197 176-byte expanded schedule, and independent one-way decay that clears each stored one-bit with probability 20%',
    game: 'Read one damaged schedule image and recover the exact fresh 16-byte master key.',
    budget: 'One image call. The image has d0 = 0.20 and d1 = 0; no plaintext, ciphertext, key, schedule or decay draws are exposed.',
    predict:
      'The schedule constraints normally isolate the fresh key; an unrelated 128-bit key has exact-match probability 2^-128.',
  }),
  starter: 'async function attack(_oracle) { return new Uint8Array(16); }',
  python: {
    starter,
    apiHint: 'def recover(oracle) -> bytes calls image() once and returns exactly 16 key bytes.',
  },
  worked: {
    source: 'async function attack(_oracle) { return new Uint8Array(16); }',
    pythonSource: solution,
    title: 'Search four schedule slices, stitch them, and certify the full expansion',
    prediction:
      'The reference search should recover nearly every fresh key under the disclosed one-way twenty-percent decay model; a random key remains a 2^-128 control.',
    explanation:
      'The solution enumerates byte candidates that contain every surviving one-bit, propagates the FIPS 197 recurrence through all ten derived round keys, joins four mutually consistent slices, and returns only a key whose complete 176-byte expansion contains the image. The browser then separately checks exact equality with the hidden key.',
  },
  createGame: () => createRecoverChallenge(),
};

export function mountColdBootChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  panel.setAttribute('aria-label', 'Challenge');
  return mountStudentWorkspace(panel, {
    exercises: [exercise],
    kind: 'Recover',
    level: 'Intermediate',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Recover a fresh AES-128 master key from one independently decayed expanded-key image.',
    intro:
      'The image is damaged, but it still carries many linked copies of information about the same key. Your program must use those relationships to reconstruct the fresh secret, then the checker expands your answer and tests the complete image. The result measures this toy memory-decay experiment, not the security of AES or a current device.',
    rules:
      'Every trial samples a fresh uniform 16-byte key and independently clears each stored one-bit of its 176-byte AES-128 expansion with probability 0.20; stored zero-bits never flip. image() may be called once and returns only a copy of that damaged schedule. Return exactly 16 bytes. A win requires both full-schedule one-way consistency and exact hidden-key equality. Invalid calls, malformed returns, exceptions and timeouts fail closed.',
    runtimeHint:
      'Every trial receives a fresh Python namespace, key and image. Python runs in an isolated worker with an external deadline; a timeout terminates it and a later Run starts clean.',
    traceHint:
      'The transcript contains only the single 176-byte damaged image. It never exports the master key, pristine schedule, decay draws or browser reconstruction state.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Predict why a surviving one-bit is a hard constraint when zero-bits never flip upward.',
        'Enumerate compatible bytes and propagate the AES-128 schedule recurrence instead of searching 128-bit keys.',
        'Join the four byte-position chains and certify a candidate against all 176 image bytes.',
        'Compare exact recoveries with the 2^-128 unrelated-key baseline and keep the conclusion inside this toy decay model.',
      ],
      handIn:
        'Submit your Python program, prediction, completed run identifier, successes and Wilson interval, plus one sentence explaining why the experiment does not show that AES encryption is broken.',
    },
    defaultTrials: 10,
    maxTrials: 10,
    pythonKit: {
      href: 'cold-boot-python-kit.zip',
      label: 'Download the Python kit',
    },
    exportFilename: 'cold-boot-recovery-experiment.json',
  });
}
