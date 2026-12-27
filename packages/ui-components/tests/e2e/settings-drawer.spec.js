import { test, expect } from '@playwright/test';
import { expectAccessible } from '../../../../tests/ui/helpers.mjs';

async function mountDrawer({ long, compact }) {
  window.panel.destroy();
  const { readSchema } = await import('@link-foundation/ui/settings');
  const { createSettingsPanel } = await import('../src/settings/index.js');
  const { schema } = readSchema(`settings: schema
  version 1
text: section
  label Text
text-size:
  type range
  default 16
  min 12
  max 24
  step 1
  label 'Text size'
  section text
editor:
  type choice
  options monaco plain
  default plain
  option-labels
    monaco '${long ? 'Monaco (Quelltexteditor mit automatischer Syntaxhervorhebung und Codevervollständigung)' : 'Monaco (code editor)'}'
    plain Plain
  label Editor
  section text`);
  window.panel = createSettingsPanel(schema, {
    mode: 'drawer',
    compactActions: compact,
    messages: long
      ? {
          close: 'Einstellungen ohne weitere Änderungen schließen',
          reset: ({ label }) =>
            `${label} auf die Standardeinstellungen zurücksetzen`,
        }
      : {},
  });
  document.body.append(window.panel.element);
  window.panel.open();
}

async function changeSize(panel) {
  const slider = panel.getByRole('slider', { name: 'Text size' });
  const track = panel.locator('ui-slider [data-part=track]');
  const number = panel.getByRole('spinbutton');
  const bar = await track.boundingBox();
  const input = await number.boundingBox();
  expect(bar.height).toBeGreaterThanOrEqual(44);
  expect(bar.width).toBeGreaterThan(100);
  expect(input.width).toBeGreaterThanOrEqual(72);
  expect(
    Math.abs(bar.y + bar.height / 2 - input.y - input.height / 2)
  ).toBeLessThan(1);
  await track.tap({ position: { x: bar.width * 0.75, y: bar.height / 2 } });
  await expect(slider).toHaveAttribute('aria-valuenow', '21');
  await expect(number).toHaveValue('21');
}

async function changeEditor(page, panel, width, long) {
  const combo = panel.getByRole('combobox', { name: 'Editor' });
  await combo.tap();
  const list = page.getByRole('listbox', { name: 'Editor' });
  const option = list.getByRole('option', { name: /Monaco/ });
  await expect(option).toBeVisible();
  const menu = await list.boundingBox();
  const trigger = await combo.boundingBox();
  expect(trigger.width).toBeGreaterThan(200);
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(width);
  expect(menu.width).toBeGreaterThanOrEqual(trigger.width - 1);
  expect((await option.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const check = list
    .getByRole('option', { name: 'Plain' })
    .locator('[data-part=indicator]');
  await expect(check).toHaveCSS('transform', 'none');
  if (long) {
    expect(menu.width).toBeGreaterThan(trigger.width);
  } else {
    expect((await option.boundingBox()).height).toBeLessThanOrEqual(48);
  }
  await option.tap();
  await expect(combo).toHaveText(/Monaco/);
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  );
}

async function resetAndClose(panel, compact, long) {
  const action = (label) =>
    panel.getByRole('button', {
      name: long
        ? `${label} auf die Standardeinstellungen zurücksetzen`
        : `Reset ${label}`,
      exact: true,
    });
  const close = panel.getByRole('button', {
    name: long ? /Einstellungen ohne/ : 'Close settings',
  });
  for (const button of [
    close,
    action('Text'),
    action('Text size'),
    action('Editor'),
  ]) {
    const box = await button.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    if (compact) {
      expect(box.width).toBe(44);
      await expect(button).toHaveAccessibleName(
        await button.getAttribute('title')
      );
    } else {
      await expect(button).toHaveText(/\S/);
    }
  }
  await action('Editor').tap();
  await expect(panel.getByRole('combobox')).toHaveText('Plain');
  await action('Text').tap();
  await expect(panel.getByRole('spinbutton')).toHaveValue('16');
  await close.tap();
  await expect(panel).toBeHidden();
}

test.use({ hasTouch: true });

for (const width of [320, 430, 1280]) {
  for (const long of [false, true]) {
    for (const compact of [false, true]) {
      test(`drawer at ${width}px, long=${long}, compact=${compact}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 932 });
        await page.goto('/packages/ui-components/examples/settings.html');
        await page.evaluate(mountDrawer, { long, compact });
        const panel = page.locator('settings-panel');
        if (compact) {
          await page.addStyleTag({
            content:
              '.settings-label, ui-slider > [data-part=label] { display: none }',
          });
        }
        await changeSize(panel);
        await changeEditor(page, panel, width, long);
        if (width === 320 && compact && long) {
          await expectAccessible(page);
        }
        await resetAndClose(panel, compact, long);
      });
    }
  }
}
