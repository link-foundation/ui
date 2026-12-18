import { test, expect } from '@playwright/test';
import { build } from 'esbuild';

test('overlapping additive star sprites combine both colors', async ({
  page,
}) => {
  const bundle = await build({
    entryPoints: ['packages/ui-animation/src/backgrounds/starfield.js'],
    bundle: true,
    globalName: 'starfield',
    write: false,
  });
  await page.setContent(
    '<canvas style="width:320px;height:160px;background:#081128"></canvas>'
  );
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const pixel = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const layers = ['#ff4060', '#0080ff'].map((color, i) => ({
      blend: 'add',
      layout: () => [{ x: i ? 0.6 : 0.4, y: 0.5, opacity: 1 }],
      createSprites() {
        const image = document.createElement('canvas');
        image.width = image.height = 120;
        const ctx = image.getContext('2d');
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(60, 60, 60, 0, Math.PI * 2);
        ctx.fill();
        return [{ image, size: 120 }];
      },
    }));
    const group = window.starfield.mountGroup(canvas, layers, {
      animate: false,
    });
    group.dispose();
    return Array.from(canvas.getContext('2d').getImageData(160, 80, 1, 1).data);
  });
  expect(pixel).toEqual([255, 192, 255, 255]);
  await expect(page.locator('canvas')).toHaveAttribute('aria-hidden', 'true');
});
