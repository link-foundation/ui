import { chromium } from 'playwright';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(
    'http://127.0.0.1:4173/packages/ui-components/examples/network-editor.html'
  );
  await page.getByLabel('strokeWidth', { exact: true }).evaluate((input) => {
    input.focus();
    input.scrollIntoView({ block: 'center' });
  });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        globalThis.requestAnimationFrame(() =>
          globalThis.requestAnimationFrame(resolve)
        )
      )
  );
  await page.screenshot({
    path: `docs/screenshots/issue-324/${process.argv[2]}.png`,
  });
} finally {
  await browser.close();
}
