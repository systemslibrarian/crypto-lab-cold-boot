/** Tier A Challenge mutations. Every mutant builds, changes the production
 * artifact, fails its named owner, and is restored in an isolated copy. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(tmpdir(), 'cold-boot-challenge-mutations-'));
const sourceFile = 'src/challenge/recover-challenge.ts';
const testFile = 'src/challenge/recover-challenge.test.ts';
const original = readFileSync(join(root, sourceFile), 'utf8');

const owners = {
  'compatible wrong key accepted': 'fails closed on a wrong key even when an all-zero image is compatible',
  'only key prefix checked': 'checks all 176 bytes rather than only the sixteen key bytes',
  'one-way containment reversed': 'checks all 176 bytes rather than only the sixteen key bytes',
  'decay probability changed': 'pins the one-way twenty-percent model and one-image budget',
  'reverse flips enabled': 'pins the one-way twenty-percent model and one-image budget',
  'second image call allowed': 'enforces one image call and ends the game on an over-budget query',
  'fifteen-byte answer accepted': 'rejects malformed return types and lengths with the actual cause',
  'page key is not random': 'a default game draws a fresh crypto key and decays about 20% of its 1 bits',
  'page decay is not random': 'a default game draws a fresh crypto key and decays about 20% of its 1 bits',
  'image call is not counted': 'enforces one image call and ends the game on an over-budget query',
  'wrong-type answer gets the generic message': 'rejects malformed return types and lengths with the actual cause',
  'loss explanations swapped': 'rejects a key whose expansion contradicts a surviving one-bit',
};

const mutations = [
  [
    'compatible wrong key accepted',
    'const won = consistent && exact;',
    'const won = consistent;',
  ],
  [
    'only key prefix checked',
    'for (let index = 0; index < SCHEDULE_BYTES; index += 1) {',
    'for (let index = 0; index < KEY_BYTES; index += 1) {',
  ],
  [
    'one-way containment reversed',
    'violation |= image[index] & ~candidate[index] & 0xff;',
    'violation |= candidate[index] & ~image[index] & 0xff;',
  ],
  [
    'decay probability changed',
    'export const CHALLENGE_DECAY = { d0: 0.2, d1: 0 } as const;',
    'export const CHALLENGE_DECAY = { d0: 0.1, d1: 0 } as const;',
  ],
  [
    'reverse flips enabled',
    'export const CHALLENGE_DECAY = { d0: 0.2, d1: 0 } as const;',
    'export const CHALLENGE_DECAY = { d0: 0.2, d1: 0.01 } as const;',
  ],
  [
    'second image call allowed',
    'export const CHALLENGE_QUERY_BUDGET = 1;',
    'export const CHALLENGE_QUERY_BUDGET = 2;',
  ],
  [
    'fifteen-byte answer accepted',
    "return readBytes(raw, 'recover(oracle)', { exact: KEY_BYTES });",
    "return readBytes(raw, 'recover(oracle)', { exact: KEY_BYTES - 1 });",
  ],
  [
    'page key is not random',
    'randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),',
    'randomBytes: (length) => new Uint8Array(length),',
  ],
  ['page decay is not random', 'random: browserRandom,', 'random: () => Math.max(0.5, browserRandom()),'],
  ['image call is not counted', 'counted: true,', 'counted: false,'],
  [
    'wrong-type answer gets the generic message',
    'if (!(raw instanceof Uint8Array) && !Array.isArray(raw)) {',
    "if (typeof raw === 'symbol') {",
  ],
  [
    'loss explanations swapped',
    'detail: won ? RESULT_TEXT.won : !consistent ? RESULT_TEXT.contradicts : RESULT_TEXT.fitsButWrong,',
    'detail: won ? RESULT_TEXT.won : !consistent ? RESULT_TEXT.fitsButWrong : RESULT_TEXT.contradicts,',
  ],
];

function run(command, args) {
  return spawnSync(command, args, {
    cwd: temporary,
    encoding: 'utf8',
    timeout: 600_000,
    maxBuffer: 32 * 1024 * 1024,
  });
}

function requirePass(command, args, label) {
  const result = run(command, args);
  if (result.error || result.status !== 0) throw new Error(`${label}\n${result.stdout}\n${result.stderr}`);
  return result;
}

function artifactHash() {
  const dist = join(temporary, 'dist');
  const files = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory).sort()) {
      const path = join(directory, entry);
      if (statSync(path).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk(dist);
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(relative(dist, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

const build = () => {
  requirePass('npm', ['run', 'build'], 'production build failed');
  return artifactHash();
};
const test = () => run('npx', ['vitest', 'run', testFile]);
const restore = () => writeFileSync(join(temporary, sourceFile), original);
const skipped = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  'test-results',
  'playwright-report',
  'mutation-logs',
  '__pycache__',
]);
const evidence = {
  recordedAt: new Date().toISOString(),
  baselinePassed: false,
  baselineArtifactSha256: '',
  sourceSha256: createHash('sha256').update(original).digest('hex'),
  mutations: [],
  restored: false,
  restoredArtifactSha256: '',
  allKilled: false,
};

try {
  cpSync(root, temporary, {
    recursive: true,
    filter: (path) => !skipped.has(relative(root, path).split(/[\\/]/)[0]),
  });
  symlinkSync(join(root, 'node_modules'), join(temporary, 'node_modules'), 'dir');
  const baselineTest = test();
  if (baselineTest.status !== 0) throw new Error(`baseline focused test failed\n${baselineTest.stdout}\n${baselineTest.stderr}`);
  evidence.baselinePassed = true;
  evidence.baselineArtifactSha256 = build();
  for (const [name, before, after] of mutations) {
    restore();
    const current = readFileSync(join(temporary, sourceFile), 'utf8');
    if (current.split(before).length !== 2) throw new Error(`${name}: mutation anchor must occur exactly once`);
    writeFileSync(join(temporary, sourceFile), current.replace(before, after));
    const mutantArtifactSha256 = build();
    if (mutantArtifactSha256 === evidence.baselineArtifactSha256) {
      throw new Error(`${name}: production artifact did not change`);
    }
    const result = test();
    const output = (result.stdout + result.stderr).replace(/\x1b\[[0-9;]*m/g, '');
    const owner = owners[name];
    if (result.status === 0 || !output.includes(owner) || !/AssertionError|expected|promise rejected/.test(output)) {
      throw new Error(`${name}: named owner did not kill the mutant\n${output}`);
    }
    evidence.mutations.push({ name, owner, mutantArtifactSha256, killed: true });
    console.log(`KILLED: ${name} (${owner}).`);
  }
  restore();
  const restoredTest = test();
  evidence.restoredArtifactSha256 = build();
  evidence.restored =
    restoredTest.status === 0 &&
    evidence.restoredArtifactSha256 === evidence.baselineArtifactSha256 &&
    readFileSync(join(temporary, sourceFile), 'utf8') === original &&
    readFileSync(join(root, sourceFile), 'utf8') === original;
  if (!evidence.restored) throw new Error('restoration did not return the exact source, artifact and passing test');
  evidence.allKilled = evidence.mutations.length === mutations.length;
  console.log(`All ${mutations.length} Challenge mutations were killed; exact artifact and focused tests restored.`);
  writeFileSync(join(root, 'mutation-evidence-challenge.json'), `${JSON.stringify(evidence, null, 2)}\n`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
