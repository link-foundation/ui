/* global Image, document, btoa, URL, Blob */
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import {
  screenshotSvg,
  differentPixels,
} from '@link-foundation/ui-convert/screenshot';

// Decode in a separate blank page, away from the captured document.
export async function decode(page, png) {
  const { width, height, bytes } = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const { width, height } = image;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    let binary = '';
    for (let i = 0; i < data.length; i += 8192) {
      binary += String.fromCharCode(...data.subarray(i, i + 8192));
    }
    return { width, height, bytes: btoa(binary) };
  }, png.toString('base64'));
  return { width, height, data: Buffer.from(bytes, 'base64') };
}

export async function render(page, svg, { width, height }) {
  await page.setViewportSize({ width, height });
  await page.setContent(
    '<style>body{margin:0}img{display:block;width:100vw;height:100vh}</style><img alt="">'
  );
  await page.locator('img').evaluate(async (img, source) => {
    img.src = URL.createObjectURL(
      new Blob([source], { type: 'image/svg+xml' })
    );
    await img.decode();
    URL.revokeObjectURL(img.src);
  }, svg);
  return page.screenshot({ omitBackground: true });
}

export async function capture(browser, url, scale, viewport) {
  const page = await browser.newPage({
    deviceScaleFactor: scale,
    viewport,
    reducedMotion: 'reduce',
  });
  try {
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    return await page.screenshot({ fullPage: true, animations: 'disabled' });
  } finally {
    await page.close();
  }
}

export async function convert(output, source, ...args) {
  if (!source) {
    throw new Error(
      'Provide output.svg and either PNG files or a URL and device scales'
    );
  }
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    const frames = [];
    if (
      URL.canParse(source) &&
      ['file:', 'http:', 'https:'].includes(new URL(source).protocol)
    ) {
      for (const scale of args.length ? args : ['1']) {
        if (!Number.isFinite(Number(scale)) || Number(scale) <= 0) {
          throw new RangeError('Expected a positive device scale');
        }
        const png = await capture(browser, source, Number(scale));
        frames.push(await decode(page, png));
      }
    } else {
      for (const file of [source, ...args]) {
        frames.push(await decode(page, await readFile(file)));
      }
    }
    const svg = screenshotSvg(frames);
    await writeFile(output, svg, { flag: 'wx' });
    for (const frame of frames) {
      const png = await render(page, svg, frame);
      const diff = differentPixels(frame, await decode(page, png));
      console.log(`${frame.width}x${frame.height}: ${diff} differing pixels`);
      if (diff) {
        process.exitCode = 1;
      }
    }
  } finally {
    await browser.close();
  }
}
