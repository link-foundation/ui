import { URL } from 'node:url';
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import {
  screenshotSvg,
  differentPixels,
} from '@link-foundation/ui-convert/screenshot';
import {
  capture,
  decode,
  render,
} from '../../examples/svg-screenshot/capture.mjs';

const directory = new URL(
  '../../dev/log/issues/343/pulls/344/',
  import.meta.url
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  console.log('Chromium', browser.version());
  const page = await browser.newPage();
  for (const kind of ['native', 'web']) {
    const frames = [];
    for (const scale of kind === 'native' ? [1, 2] : [1, 1.25, 2]) {
      const file = new URL(`${kind}-${scale}.png`, directory);
      if (kind === 'web') {
        const png = await capture(
          browser,
          new URL('card.html', import.meta.url).href,
          scale,
          { width: 200, height: 84 }
        );
        await writeFile(file, png);
      }
      frames.push(await decode(page, await readFile(file)));
    }
    const single = screenshotSvg(frames.slice(0, 1));
    const all = screenshotSvg(frames);
    console.log(kind, 'bytes', single.length, all.length);
    for (const frame of frames) {
      const results = [];
      for (const svg of [single, all]) {
        const png = await render(page, svg, frame);
        results.push(differentPixels(frame, await decode(page, png)));
        if (frame === frames.at(-1) && svg === all) {
          await writeFile(new URL(`${kind}-render.png`, directory), png);
        }
      }
      console.log(frame.width, frame.height, ...results);
    }
  }
} finally {
  await browser.close();
}
