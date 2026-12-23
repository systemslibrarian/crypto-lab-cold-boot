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
  label: 'Recover the key from one damaged expanded key',
  description:
    'The image is a damaged copy of the 176-byte AES-128 expanded key. Use the links between its round keys to find the exact 16-byte key.',
  inputHint: 'Return exactly 16 bytes: the AES-128 key, in the same byte order as the first 16 bytes of the expanded key.',
  apiHint:
    'def recover(oracle) -> bytes: call oracle.image() once to get the 176-byte image, then return the 16 key bytes. The page expands your key, checks it against all 176 image bytes, and checks that it is the hidden key.',
  metric: {
    kind: 'recovery',
    explanation:
      'The success rate is the share of games in which your program returned the exact 16-byte key. A random 16-byte guess is right with probability 2^-128, so it never wins in practice.',
  },
  card: withReading('challenge', {
    construction:
      'A fresh random AES-128 key and its 176-byte expanded key (FIPS 197). Each 1 bit of the expanded key becomes 0 with probability 0.20. A 0 bit never becomes 1.',
    game: 'Your program gets the damaged copy (the image) and must return the exact 16-byte key.',
    budget: 'One call to image(). No plaintext, no ciphertext, no key and no clean expanded key. At most 4 seconds per game.',
    predict:
      'What success rate do you expect? Compare it with a program that returns the first 16 image bytes unchanged: it is right only when no key bit decayed, about 1 game in 700,000.',
  }),
  starter: 'async function attack(_oracle) { return new Uint8Array(16); }',
  python: {
    starter,
    apiHint: 'def recover(oracle) -> bytes: call oracle.image() once and return exactly 16 key bytes.',
  },
  worked: {
    source: 'async function attack(_oracle) { return new Uint8Array(16); }',
    pythonSource: solution,
    title: 'Search one slice, find the other three from it, and check the whole expansion',
    prediction:
      'The worked solution should find the exact key in every game, in well under a second each. The first 16 image bytes unchanged are the key only about 1 game in 700,000.',
    explanation:
      'Decay only turns 1 bits into 0, so the true expanded key has every 1 bit that the image shows (the hard test). The solution searches one slice through all ten round keys and keeps only the chains that pass the hard test. Each other slice then follows almost for free, because the byte it needs from its neighbour is already known. It joins the four slices into a key, expands it and checks all 176 bytes; the page then checks separately that this is the hidden key. The 160 bytes after the key are what make this work: with the 16 key bytes alone, far too many keys remain (Exhibit 3 counts them). That is why keeping the expanded key in memory has a security cost.',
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
    goal: 'Recover a fresh AES-128 key from one damaged copy of its expanded key.',
    intro:
      'The image is the 176-byte expanded key after part of it has decayed. It still holds many linked copies of information about the same 16-byte key. Your program uses these links to find the exact key. The result measures a toy decay model in this lab, not the security of AES or of a real computer.',
    rules:
      'Every game draws a new random 16-byte key. Each 1 bit of its 176-byte expanded key becomes 0 with probability 0.20, and a 0 bit never becomes 1. Your program may call image() once; it returns this damaged copy. Return exactly 16 bytes. You win only when your key is the exact hidden key; the page also checks that its whole expansion has every 1 bit that the image shows. A wrong key is a loss. A second image() call, an answer of the wrong type or length, an error or more than 4 seconds ends the batch as an error, never as a win.',
    runtimeHint:
      'Each game gets a fresh key, a fresh image and a fresh Python namespace. Your program runs in a separate Python worker. After 4 seconds it is stopped, and the next Run starts clean.',
    traceHint:
      'The record shows the one damaged image that your program received. It never shows the key or the clean expanded key.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Predict: decay only turns 1 bits into 0. Why must the true expanded key have every 1 bit that the image shows?',
        'Count: how many keys are left if you use only the 16 key bytes of the image? Exhibit 3 counts them.',
        'Write the search: for one slice, try only the bytes that pass this test, and follow the AES-128 key expansion through the round keys.',
        'Join the four slices into a key, expand it, and check it against all 176 image bytes.',
        'Run 20 games. Compare your success rate with a program that returns the first 16 image bytes unchanged.',
      ],
      handIn:
        'Your Python program, your prediction, the file from Export experiment JSON, and one sentence on why this toy experiment does not show that AES encryption is broken.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: {
      href: 'cold-boot-python-kit.zip',
      label: 'Download the Python kit',
    },
    exportFilename: 'cold-boot-recovery-experiment.json',
  });
}
