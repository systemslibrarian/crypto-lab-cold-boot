import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { lintPythonSource } from 'crypto-lab-hidden-bit/experiments';
import { describe, expect, it } from 'vitest';

import { CHALLENGE_DECAY, CHALLENGE_QUERY_BUDGET, RESULT_TEXT } from './challenge/recover-challenge';
import { PYTHON_SCHEDULE_RECOVERY, PYTHON_STARTER } from './student-challenge';

const kit = resolve('python');
const read = (path: string): string => readFileSync(resolve(kit, path), 'utf8');

// The kit's tests need Python 3.10 or newer. Where that is missing, the last
// test below is reported as skipped.
const python = spawnSync('python3', ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)'], {
  encoding: 'utf8',
});
const pythonReady = !python.error && python.status === 0;

/** A Python string constant from oracle.py, joined across its lines. */
function pythonText(source: string, name: string): string {
  const match = new RegExp(`^${name} = \\(?\\s*([\\s\\S]*?)\\n(?=\\)|[A-Z_]+ = |\\n)`, 'm').exec(source);
  if (!match) throw new Error(`oracle.py has no ${name}`);
  return [...match[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((part) => part[1]).join('');
}

describe('take-home Python kit', () => {
  it('ships the same starter and worked solution as the page', () => {
    expect(read('starters/recover.py')).toBe(PYTHON_STARTER);
    expect(read('solutions/schedule_recover.py')).toBe(PYTHON_SCHEDULE_RECOVERY);
    // The editor's pre-run hints would otherwise warn about correct code.
    expect(lintPythonSource(PYTHON_STARTER)).toEqual([]);
    expect(lintPythonSource(PYTHON_SCHEDULE_RECOVERY)).toEqual([]);
    expect(PYTHON_STARTER).toContain('# TODO');
  });

  it('states the same limits and result texts as the page game', () => {
    const oracle = read('oracle.py');
    expect(oracle).toContain(`\nD0 = ${CHALLENGE_DECAY.d0.toFixed(2)}\n`);
    expect(oracle).toContain(`\nD1 = ${CHALLENGE_DECAY.d1.toFixed(1)}\n`);
    expect(oracle).toContain(`\nIMAGE_CALLS = ${CHALLENGE_QUERY_BUDGET}\n`);
    expect(read('run_game.py')).toContain('\nTIME_LIMIT = 4.0 ');
    expect(pythonText(oracle, 'TITLE_WON')).toBe(RESULT_TEXT.wonTitle);
    expect(pythonText(oracle, 'TITLE_LOST')).toBe(RESULT_TEXT.lostTitle);
    expect(pythonText(oracle, 'DETAIL_WON')).toBe(RESULT_TEXT.won);
    expect(pythonText(oracle, 'DETAIL_CONTRADICTS')).toBe(RESULT_TEXT.contradicts);
    expect(pythonText(oracle, 'DETAIL_FITS_BUT_WRONG')).toBe(RESULT_TEXT.fitsButWrong);
  });

  it.skipIf(!pythonReady)(
    'passes its own tests (python3 -m unittest)',
    () => {
      const run = spawnSync('python3', ['-B', '-m', 'unittest', 'discover', '-s', 'tests'], {
        cwd: kit,
        encoding: 'utf8',
        timeout: 240_000,
        env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
      });
      const summary = run.stderr.trim().split('\n').slice(-3).join(' | ');
      console.log(`python kit: ${summary}`);
      expect(run.status, run.stderr.slice(-3000)).toBe(0);
    },
    300_000,
  );
});
