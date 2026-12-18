import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

for (const width of [380, 1280]) {
  test(`key schedule and hibernation distinguish implementation choices at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('.');
    const schedule = page.locator('#panel-schedule');
    await expect(schedule).toContainText('eleven 16-byte round keys');
    await expect(schedule).toContainText('initial AddRoundKey and one for each of ten rounds');
    await expect(schedule).toContainText('how long it stays in memory depend on the implementation');

    await page.getByRole('tab', { name: /What Defends/ }).click();
    const hibernate = page.getByText(/Hibernation writes system state/);
    await expect(hibernate).toBeVisible();
    await expect(hibernate).toContainText('protects that file and authenticates resume');
    await expect(page.getByText(/sleep keeps DRAM powered/)).toBeVisible();

    const result = await new AxeBuilder({ page })
      .include('#panel-defends')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(result.violations).toEqual([]);
  });
}
