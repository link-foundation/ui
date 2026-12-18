import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expectAccessible } from '../../../../tests/ui/helpers.mjs';

const path = '/packages/ui-components/examples/network-editor.html';
async function open(page) {
  await page.goto(path);
  await page.waitForFunction(() => globalThis.networkEditorExample);
}
async function ready(page) {
  await page.evaluate(() => globalThis.networkEditorExample.editor.ready);
}

test('notations edit the presentation, invalid bases preserve preview, and controls are accessible', async ({
  page,
}) => {
  await open(page);
  await page.getByLabel('number', { exact: true }).fill('0120');
  await ready(page);
  await expect(page.getByLabel('pairs', { exact: true })).toHaveValue('01 20');
  await expect(page.getByLabel('theory', { exact: true })).toHaveValue(
    'λ = {1 ↦ (0, 1), 2 ↦ (2, 0)}'
  );
  await expect(page.getByLabel('links', { exact: true })).toHaveValue(
    '(1: 0 1) (2: 2 0)'
  );
  const before = await page.locator('#preview').innerHTML();
  await page.getByLabel('number', { exact: true }).fill('0120₄');
  await ready(page);
  await expect(page.getByLabel('number', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true'
  );
  await expect(page.locator('#editor-number-error')).toContainText('base');
  expect(await page.locator('#preview').innerHTML()).toBe(before);

  const links = page.getByLabel('links', { exact: true });
  await links.fill('(1: 1, 1) (2: 2,0)');
  await ready(page);
  await expect(page.getByLabel('pairs', { exact: true })).toHaveValue('11 20');
  const edited = await page.locator('#preview').innerHTML();
  await links.fill('((1: 0 1))');
  await ready(page);
  await expect(links).toHaveAttribute('aria-invalid', 'true');
  expect(await page.locator('#preview').innerHTML()).toBe(edited);

  await page
    .getByLabel('theory', { exact: true })
    .fill('N² = {1 ↦ (0, 1), 2 ↦ (2, 0)}');
  await ready(page);
  await expect(links).toHaveValue('(1: 0 1) (2: 2 0)');
  await page.getByLabel('number', { exact: true }).fill('0120₃');
  await ready(page);
  await expectAccessible(page);
  await expect(
    page.getByRole('group', { name: 'Notations', exact: true })
  ).toHaveScreenshot('network-editor-notations.png');
});

test('URL writes wait for slider release and preserve or clear pinned frames', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    globalThis.urlWrites = [];
    const original = globalThis.history.replaceState.bind(globalThis.history);
    globalThis.history.replaceState = (...args) => {
      globalThis.urlWrites.push(args[2]);
      return original(...args);
    };
  });
  const tension = page.getByLabel('tension', { exact: true });
  await tension.scrollIntoViewIfNeeded();
  const box = await tension.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2);
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => globalThis.urlWrites.length)).toBe(0);
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => globalThis.urlWrites.length))
    .toBe(1);
  await page.evaluate(() =>
    globalThis.networkEditorExample.editor.updateOptions({ frame: [2, 10, -5] })
  );
  await page.getByLabel('color', { exact: true }).fill('#abcdef');
  await ready(page);
  await expect
    .poll(() =>
      page.evaluate(() =>
        new globalThis.URL(globalThis.location.href).searchParams.has('frame')
      )
    )
    .toBe(true);
  await tension.focus();
  await page.keyboard.press('ArrowRight');
  await ready(page);
  await expect
    .poll(() =>
      page.evaluate(() =>
        new globalThis.URL(globalThis.location.href).searchParams.has('frame')
      )
    )
    .toBe(false);
});

test('raster downloads are exactly the presentation raster and LiNo has one link per line', async ({
  page,
}, info) => {
  await open(page);
  await page.evaluate(() =>
    globalThis.networkEditorExample.editor.updateOptions({
      'background.color': '#123456',
      width: 320,
      height: 200,
      quality: 0.67,
      linkColors: ['#c05a14'],
      linejoin: 'bevel',
      'caption.mode': 'pairs',
      'caption.position': 'top',
      title: 'Rectangular network',
    })
  );
  const formats = [
    ['PNG', 'image/png', 'png'],
    ['JPEG', 'image/jpeg', 'jpg'],
  ];
  if (
    await page.evaluate(() =>
      document
        .createElement('canvas')
        .toDataURL('image/webp')
        .startsWith('data:image/webp')
    )
  ) {
    formats.push(['WEBP', 'image/webp', 'webp']);
  }
  const preview = page.locator('#preview svg');
  await expect(preview).toHaveAttribute('viewBox', '0 0 160 100');
  await expect(preview.locator('title')).toHaveText('Rectangular network');
  for (const [label, type, extension] of formats) {
    const expected = await page.evaluate(async (type) => {
      const p = globalThis.networkEditorExample.presentation;
      return [
        ...new Uint8Array(
          await (
            await p.toRaster(type, { background: '#123456', quality: 0.67 })
          ).arrayBuffer()
        ),
      ];
    }, type);
    const downloadPromise = page.waitForEvent('download');
    await page
      .getByRole('button', { name: `Download ${label}`, exact: true })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(
      `links-network-11-22-12.${extension}`
    );
    const destination = info.outputPath(`download.${extension}`);
    await download.saveAs(destination);
    expect([...(await readFile(destination))]).toEqual(expected);
  }
  const result = await page.evaluate(async () => {
    const blob = await globalThis.networkEditorExample.presentation.toRaster(
      'image/jpeg',
      { background: '#123456' }
    );
    const bitmap = await globalThis.createImageBitmap(blob),
      canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return {
      dimensions: [bitmap.width, bitmap.height],
      pixel: [...context.getImageData(0, 0, 1, 1).data],
    };
  });
  expect(result.dimensions).toEqual([320, 200]);
  expect(Math.abs(result.pixel[0] - 18)).toBeLessThan(4);
  expect(Math.abs(result.pixel[1] - 52)).toBeLessThan(4);
  expect(Math.abs(result.pixel[2] - 86)).toBeLessThan(4);
  const downloadPromise = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Download LINO', exact: true })
    .click();
  const download = await downloadPromise,
    destination = info.outputPath('network.lino');
  await download.saveAs(destination);
  expect((await readFile(destination, 'utf8')).trim().split('\n')).toEqual([
    '1: 1 1',
    '2: 2 2',
    '3: 1 2',
  ]);
});

test('ClipboardItem is constructed in the image click activation stack', async ({
  page,
}) => {
  await page.addInitScript(() => {
    globalThis.clipboardRecord = {};
    globalThis.ClipboardItem = class {
      constructor(data) {
        globalThis.clipboardRecord.active =
          globalThis.navigator.userActivation.isActive;
        globalThis.clipboardRecord.promise =
          data['image/png'] instanceof Promise;
      }
    };
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: { write: async () => {}, writeText: async () => {} },
    });
  });
  await open(page);
  await page.getByRole('button', { name: 'Copy image', exact: true }).click();
  expect(await page.evaluate(() => globalThis.clipboardRecord)).toEqual({
    active: true,
    promise: true,
  });
  await expect(page.getByRole('status')).toHaveText('Done');
});

test('Apply uses the default worker and saves a clean 22 11 with the original fit', async ({
  page,
}) => {
  await page.goto(`${path}?code=2211`);
  await page.waitForFunction(() => globalThis.networkEditorExample);
  const original = await page.evaluate(
    () =>
      globalThis.networkEditorExample.presentation.snapshot().frame.transform
  );
  const worker = page.waitForEvent('worker');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  expect((await worker).url()).toContain('network-collision.worker.mjs');
  await ready(page);
  await expect(page.getByRole('status')).toHaveText('Collisions 2 → 0');
  await expect
    .poll(() => new globalThis.URL(page.url()).searchParams.has('frame'))
    .toBe(true);
  const after = await page.evaluate(() => {
    const { presentation, editor } = globalThis.networkEditorExample;
    return {
      transform: presentation.snapshot().frame.transform,
      options: editor.snapshot().options,
      preview: document.querySelector('#preview').innerHTML,
      svg: presentation.toSvg(),
    };
  });
  expect(after.transform).toEqual(original);
  expect(after.options.turns[0][0] * after.options.turns[0][1]).toBeLessThan(0);
  expect(after.options.linkGaps).toEqual([]);
  expect(after.preview).toBe(after.svg);
  await expectAccessible(page);
});

test('a real worker terminates during dense search and rejects before the next frame', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const { createCollisionSolver } =
      await import('/packages/ui-components/src/links-view/collision-job.js');
    let terminated = false;
    class ObservedWorker extends globalThis.Worker {
      terminate() {
        terminated = true;
        super.terminate();
      }
    }
    const links = Array.from({ length: 24 }, (_, i) => [
      ((i + 9) % 24) + 1,
      ((i + 14) % 24) + 1,
    ]);
    const controller = new AbortController();
    const solve = createCollisionSolver({ Worker: ObservedWorker });
    const pending = solve(links, {}, { signal: controller.signal }).catch(
      (error) => error.name
    );
    await new Promise((resolve) => globalThis.setTimeout(resolve, 150));
    controller.abort();
    const name = await Promise.race([
      pending,
      new Promise((resolve) =>
        globalThis.requestAnimationFrame(() => resolve('late'))
      ),
    ]);
    return { name, terminated };
  });
  expect(result).toEqual({ name: 'AbortError', terminated: true });
});

test('host mounts localize actions and release a held key outside the default root', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => {
          if (text.startsWith('<svg')) {
            throw new Error('clipboard denied');
          }
        },
      },
    });
  });
  await page.goto(`${path}?filter=one&code=11+22+12&filter=two`);
  await page.waitForFunction(() => globalThis.networkEditorExample);
  await page.evaluate(async () => {
    const { createNetworkEditor } =
      await import('/packages/ui-components/src/links-view/network-editor/editor.js');
    const controlled = globalThis.networkEditorExample;
    controlled.editor.dispose();
    const root = document.getElementById('editor');
    const mounts = {};
    for (const panel of ['notations', 'links', 'styles', 'actions']) {
      const section = document.createElement('section');
      const heading = document.createElement('h2');
      heading.textContent = panel;
      section.id = `host-${panel}`;
      section.append(heading);
      root.before(section);
      mounts[panel] = section;
    }
    controlled.editor = createNetworkEditor(root, {
      presentation: controlled.presentation,
      mounts,
      messages: {
        notations: 'Representaciones',
        addLink: 'Añadir vínculo',
        share: 'Compartir',
        done: 'Listo',
        error: 'Error de exportación: {detail}',
        'download.jpg': 'Guardar JPEG',
        'target.Mastodon': 'En el fediverso',
      },
      share: {
        title: 'Mi red',
        mastodonInstance: 'fosstodon.org',
        emailBody: 'Mira {title}\n{url}',
      },
    });
    globalThis.urlWrites = [];
    const replaceState = globalThis.history.replaceState.bind(
      globalThis.history
    );
    globalThis.history.replaceState = (...args) => {
      globalThis.urlWrites.push(args[2]);
      return replaceState(...args);
    };
  });
  await expect(
    page
      .locator('#host-notations')
      .getByRole('group', { name: 'Representaciones' })
  ).toBeVisible();
  await expect(
    page.locator('#host-links').getByRole('button', { name: 'Añadir vínculo' })
  ).toBeVisible();
  const actions = page.locator('#host-actions');
  await expect(
    actions.getByRole('button', { name: 'Compartir' })
  ).toBeVisible();
  await expect(
    actions.getByRole('button', { name: 'Guardar JPEG' })
  ).toBeVisible();
  await expect(
    actions.getByRole('link', { name: 'En el fediverso' })
  ).toHaveAttribute('href', /^https:\/\/fosstodon\.org\/share\?text=Mi%20red/u);
  await actions.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect(actions.getByRole('status')).toHaveText('Listo');
  await actions.getByRole('button', { name: 'Copy SVG', exact: true }).click();
  await expect(actions.getByRole('alert')).toHaveText(
    'Error de exportación: clipboard denied'
  );

  const slider = page
    .locator('#host-styles')
    .getByLabel('tension', { exact: true });
  await slider.focus();
  await page.keyboard.down('ArrowRight');
  await ready(page);
  expect(await page.evaluate(() => globalThis.urlWrites)).toEqual([]);
  await actions.getByRole('button', { name: 'Compartir' }).focus();
  await page.evaluate(() =>
    globalThis.networkEditorExample.editor.updateOptions({ width: 480 })
  );
  await expect
    .poll(() => page.evaluate(() => globalThis.urlWrites.length))
    .toBe(1);
  const url = new globalThis.URL(page.url());
  expect(url.searchParams.getAll('filter')).toEqual(['one', 'two']);
  expect(url.searchParams.get('width')).toBe('480');
  await page.evaluate(() =>
    globalThis.networkEditorExample.presentation.update({})
  );
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => globalThis.urlWrites.length)).toBe(1);
  await page.keyboard.up('ArrowRight');
  await page.evaluate(() => globalThis.networkEditorExample.editor.dispose());
  await expect(page.locator('#host-actions').getByRole('heading')).toHaveText(
    'actions'
  );
  await expect(actions.getByRole('button')).toHaveCount(0);
});

test('compact preview follows the export without moving slider focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const image = page.locator('.network-compact-preview img');
  const slider = page.getByLabel('strokeWidth', { exact: true });
  await expect(image).toHaveCount(0);
  await slider.focus();
  const center = () =>
    slider.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await center();
  await expect(image).toBeVisible();
  const initial = await image.getAttribute('src');
  await slider.press('ArrowRight');
  await expect(image).not.toHaveAttribute('src', initial);
  await expect
    .poll(() =>
      image.evaluate(
        (img) =>
          img.naturalWidth > 0 &&
          decodeURIComponent(img.src.split(',')[1]) ===
            globalThis.networkEditorExample.presentation.toSvg()
      )
    )
    .toBe(true);
  for (const [width, height] of [
    [320, 640],
    [640, 320],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    await center();
    await expect(slider).toBeFocused();
    const dock = await page
      .locator('.network-compact-preview > div')
      .boundingBox();
    expect(dock.y).toBe(16);
    expect(dock.y + dock.height).toBeLessThan(
      (await slider.locator('..').boundingBox()).y
    );
    expect(
      await page.evaluate(() => globalThis.document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
  }
  const toggle = page.getByRole('button', { name: 'Live preview' });
  await toggle.focus();
  await toggle.press('Enter');
  await expect(image).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await toggle.press('Enter');
  await expect(image).toBeVisible();
  await slider.focus();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(toggle).toHaveCount(0);
  await expect(slider).toBeFocused();
});
