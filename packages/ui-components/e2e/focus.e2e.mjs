import { test, expect } from '@playwright/test';

test('modal focus skips CSS-hidden controls on entry and wrap', async ({
  page,
}) => {
  await page.goto('/packages/ui-components/e2e/pages/focus.html');
  const ids = await page.evaluate(async () => {
    const { tabbables } =
      await import('/packages/ui-components/src/a11y/focus.js');
    return tabbables(document.querySelector('#dialog')).map((item) => item.id);
  });
  expect(ids).toEqual(['first', 'last']);
  await expect(page.locator('#first')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#last')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#first')).toBeFocused();
});
