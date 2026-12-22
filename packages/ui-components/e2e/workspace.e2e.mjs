import { test, expect } from '@playwright/test';
import { expectAccessible } from '../../../tests/ui/helpers.mjs';

for (const colorScheme of ['light', 'dark']) {
  test(`workspace at 320px with 150% text in ${colorScheme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.emulateMedia({ colorScheme });
    const rtl = colorScheme === 'dark';
    await page.goto(
      `/packages/ui-components/e2e/pages/workspace.html${rtl ? '?rtl' : ''}`
    );
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(3);
    await expect(page.getByRole('combobox')).toHaveCount(3);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(320);
    await tabs.first().focus();
    for (const [key, index] of [
      ['ArrowRight', rtl ? 2 : 1],
      ['Home', 0],
      ['End', 2],
      ['ArrowLeft', rtl ? 0 : 1],
    ]) {
      await page.keyboard.press(key);
      const tab = tabs.nth(index);
      await expect(tab).toBeFocused();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('[role=tab][tabindex="0"]')).toHaveCount(1);
      await expect(page.getByRole('tabpanel')).toHaveAccessibleName(
        ['Übersetzen', 'Regeln', 'Standards'][index]
      );
    }
    await expectAccessible(page);
  });
}
