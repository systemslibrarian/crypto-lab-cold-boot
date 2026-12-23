import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const SOLUTION = readFileSync(new URL('../python/solutions/schedule_recover.py', import.meta.url), 'utf8');
const ZERO = 'def recover(oracle) -> bytes:\n    oracle.image()\n    return bytes(16)\n';
// The control: the worked solution with its key idea removed. It returns the
// first 16 image bytes unchanged. That is the key only when no key bit decayed:
// probability 0.9^128, about 1 in 700,000 per game, so 10 games lose.
const CONTROL = SOLUTION.replace('    return _recover_image(image)\n', '    return image[:16]\n');

async function enter(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./#challenge');
  await expect(page.getByRole('tab', { name: /^Challenge$/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#student-code')).toBeVisible({ timeout: 180_000 });
}

async function runBatch(page: Page, source: string, trials: number): Promise<number> {
  await page.locator('#student-code').fill(source);
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

test.describe('Python recovery Challenge', () => {
  test.setTimeout(300_000);

  test('uses the standard final tab, lazy runtime, deep links, control order and visible reading section', async ({ page }) => {
    const pyodideRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) pyodideRequests.push(request.url());
    });
    await page.goto('.');
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    // The strip numbers each cell; the number is aria-hidden, so the tab is still named by its title alone.
    await expect(page.getByRole('tab').last()).toHaveText('08 Challenge');
    await expect(page.getByRole('tab').last()).toHaveAccessibleName('Challenge');
    await expect(page.locator('main > section').last()).toHaveId('challenge');
    await expect(page.locator('#further-reading')).toBeVisible();
    await expect(page.locator('main #further-reading')).toHaveCount(0);
    await expect(page.locator('#further-reading h2')).toHaveText('Further reading');
    await expect(page.locator('#further-reading li')).toHaveCount(8);
    expect(pyodideRequests).toEqual([]);

    for (const anchor of ['student-adversary', 'attack-challenge', 'challenge']) {
      await page.goto(`./#${anchor}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.getByRole('tab', { name: /^Challenge$/ })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#student-code')).toBeVisible({ timeout: 180_000 });
    }
    await expect(page.locator('#challenge h2')).toHaveText('Challenge');
    await expect(page.locator('.challenge-kind')).toHaveText('Recover');
    await expect(page.locator('.challenge-level')).toHaveText('Intermediate');
    await expect(page.locator('#challenge')).toHaveAttribute('data-language', 'python');
    await expect(page.locator('input[name="student-language"]')).toHaveCount(0);
    await expect(page.locator('#student-code')).toHaveValue(/^def recover\(oracle\) -> bytes:/);
    expect(
      await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.challengePart),
      ),
    ).toEqual(['title', 'goal', 'intro', 'reference', 'editor', 'execution', 'results', 'solution', 'share', 'kit']);
    await expect(page.locator('#student-python-kit a')).toHaveAttribute('href', 'cold-boot-python-kit.zip');
    expect(pyodideRequests).toEqual([]);
  });

  test('the known-good reconstruction wins and the unrelated-key control loses', async ({ page }) => {
    await enter(page);
    // 20 games: one slow game (over 4 seconds) would end the batch as an error.
    expect(await runBatch(page, SOLUTION, 20)).toBe(20);
    const goodId = await page.locator('#student-state').getAttribute('data-run-id');
    expect(await runBatch(page, ZERO, 10)).toBe(0);
    expect(await page.locator('#student-state').getAttribute('data-run-id')).not.toBe(goodId);
    expect(CONTROL).not.toBe(SOLUTION);
    expect(await runBatch(page, CONTROL, 10)).toBe(0);
    await expect(page.locator('#student-trial')).toContainText('Candidate key rejected');
  });

  test('edits retire results, no-op events preserve them, reruns are fresh and duplicates are ignored', async ({ page }) => {
    await enter(page);
    await page.locator('#student-code').fill(ZERO);
    await page.locator('#student-trials').fill('10');
    await page.locator('#student-run').click();
    await page.locator('#student-run').dispatchEvent('click');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
    const first = await page.locator('#student-state').getAttribute('data-run-id');
    await expect(page.locator('#student-batches-attempted')).toHaveText('1');
    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(page.locator('#student-state')).toHaveAttribute('data-run-id', first!);
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
    expect(await page.locator('#student-state').getAttribute('data-run-id')).not.toBe(first);
    await expect(page.locator('#student-batches-attempted')).toHaveText('2');
    await page.locator('#student-code').fill(`${ZERO}\n# changed\n`);
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'retired');
    await expect(page.locator('#student-state')).toContainText('Run again');
  });

  test('wrong schemas, over-budget calls, exceptions, timeout and oversized sharing fail closed', async ({ page }) => {
    await enter(page);
    for (const [source, message] of [
      [
        'def recover(oracle) -> bytes:\n    return "not bytes"\n',
        'recover(oracle) must return 16 bytes, for example bytes(16), but it returned text (a str).',
      ],
      ['def recover(oracle) -> bytes:\n    return oracle.image()\n', 'must be exactly 16 bytes (1 block), but you sent 176'],
      ['def recover(oracle) -> bytes:\n    oracle.image()\n    oracle.image()\n    return bytes(16)\n', 'Over budget'],
      ["def recover(oracle) -> bytes:\n    raise ValueError('student boom')\n", 'student boom'],
    ] as const) {
      await page.locator('#student-code').fill(source);
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
      await expect(page.locator('#student-state')).toContainText(message);
      await expect(page.locator('#student-completed')).toHaveText('0');
    }
    await page.locator('#student-code').fill('def recover(oracle) -> bytes:\n    while True:\n        pass\n');
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
    await expect(page.locator('#student-state')).toContainText('time limit');
    expect(await runBatch(page, ZERO, 10)).toBe(0);
    await page.locator('#student-code').fill(`# ${'x'.repeat(9000)}\n${ZERO}`);
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share as a link');
  });

  test('runtime-load failure names the cause, links the kit, and later recovers', async ({ page }) => {
    await page.route('**/pyodide/**', (route) => route.fulfill({ status: 404, body: 'gone' }));
    await enter(page);
    await page.locator('#student-code').fill(ZERO);
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 60_000 });
    await expect(page.locator('#student-state')).toContainText('Python could not be loaded');
    await expect(page.locator('#student-python-fallback a')).toHaveAttribute('href', 'cold-boot-python-kit.zip');
    await page.unroute('**/pyodide/**');
    expect(await runBatch(page, ZERO, 10)).toBe(0);
  });

  test('Share my solution stores only code in the fragment and never auto-runs it', async ({ page, context }) => {
    await enter(page);
    await page.locator('#student-code').fill(ZERO);
    await page.locator('#student-share').click();
    const link = await page.locator('#student-share-link').inputValue();
    const url = new URL(link);
    expect(url.search).toBe('');
    expect(url.hash.startsWith('#share=')).toBe(true);
    const second = await context.newPage();
    const requests: string[] = [];
    second.on('request', (request) => requests.push(request.url()));
    await second.goto(link);
    await expect(second.locator('#student-code')).toHaveValue(ZERO);
    await expect(second.locator('#student-share-status')).toContainText('It has not been run');
    await expect(second.locator('#student-attempted')).toHaveText('0');
    expect(requests.some((request) => request.includes('share='))).toBe(false);
    expect(requests.some((request) => request.includes('/pyodide/'))).toBe(false);
  });
});
