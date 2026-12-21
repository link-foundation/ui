import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { URL, pathToFileURL } from 'node:url';
import {
  screenshotSvg,
  differentPixels,
} from '@link-foundation/ui-convert/screenshot';
import {
  capture,
  decode,
  render,
} from '../../../examples/svg-screenshot/capture.mjs';

test('one vector document reproduces real captures at every recorded size', async ({
  browser,
  page,
  browserName,
}, testInfo) => {
  test.skip(browserName !== 'chromium', 'The capture example targets Chromium');
  for (const source of ['web', 'native']) {
    const frames = [];
    for (const scale of [1, 2]) {
      const png =
        source === 'web'
          ? await capture(
              browser,
              new URL(
                '../../../experiments/issue-343/card.html',
                import.meta.url
              ).href,
              scale,
              { width: 200, height: 84 }
            )
          : await readFile(
              new URL(
                `../../../dev/log/issues/343/pulls/344/native-${scale}.png`,
                import.meta.url
              )
            );
      frames.push(await decode(page, png));
    }
    const svg = pathToFileURL(testInfo.outputPath(`${source}.svg`));
    await writeFile(svg, screenshotSvg(frames));
    for (const frame of frames) {
      const actual = await decode(page, await render(page, svg, frame));
      expect(differentPixels(frame, actual)).toBe(0);
    }
    const fallback = await render(page, screenshotSvg([frames[0]]), frames[1]);
    expect(
      differentPixels(frames[1], await decode(page, fallback))
    ).toBeGreaterThan(0);
  }
});

test('one capture scales to an unseen size for aligned flat geometry', async ({
  browser,
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The capture example targets Chromium');
  const url = `data:text/html,${encodeURIComponent(
    '<style>body{margin:0;background:navy}main{width:24px;height:16px;background:gold}</style><main></main>'
  )}`;
  const viewport = { width: 64, height: 32 };
  const original = await decode(page, await capture(browser, url, 1, viewport));
  const target = await decode(page, await capture(browser, url, 1.5, viewport));
  const actual = await render(page, screenshotSvg([original]), target);
  expect(differentPixels(target, await decode(page, actual))).toBe(0);
});
