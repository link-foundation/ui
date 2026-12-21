/** Compare the live fixture with a saved SVG or with its resolution rule removed. */
import assert from 'node:assert/strict';
import { pathToFileURL, URL } from 'node:url';
import { chromium } from '@playwright/test';
import { differentPixels } from '@link-foundation/ui-convert/screenshot';
import { decode, render } from '../../examples/svg-screenshot/capture.mjs';

const [saved, scale] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage();
  const viewport = saved
    ? { width: 1280, height: 720 }
    : { width: 200, height: 84 };
  for (const deviceScaleFactor of saved ? [Number(scale)] : [1, 1.25, 2]) {
    const source = await browser.newPage({ viewport, deviceScaleFactor });
    await source.goto(new URL('card.html', import.meta.url).href);
    await source.evaluate(() => globalThis.document.fonts.ready);
    const reference = await source.screenshot({ fullPage: true });
    let candidate;
    if (saved) {
      await source.close();
      candidate = await render(page, pathToFileURL(saved), {
        width: Math.round(viewport.width * deviceScaleFactor),
        height: Math.round(viewport.height * deviceScaleFactor),
      });
    } else {
      await source.evaluate(() => {
        const sheet = globalThis.document.styleSheets[0];
        const index = Array.from(sheet.cssRules).findIndex(
          (rule) => rule instanceof globalThis.CSSMediaRule
        );
        sheet.deleteRule(index);
      });
      candidate = await source.screenshot({ fullPage: true });
      await source.close();
    }
    // Close the SVG before decoding either PNG to keep the peaks separate.
    await page.goto('about:blank');
    const changed = differentPixels(
      await decode(page, reference),
      await decode(page, candidate)
    );
    console.log(
      deviceScaleFactor,
      changed,
      'changed pixels',
      reference.equals(candidate)
        ? 'identical PNG bytes'
        : 'different PNG bytes'
    );
    if (saved || deviceScaleFactor < 2) {
      assert.equal(changed, 0);
    } else {
      assert.ok(changed > 0);
    }
  }
} finally {
  await browser.close();
}
