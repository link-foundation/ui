import { expect, test } from '@playwright/test';
import { loadTheme } from '@link-foundation/ui-themes';
import { compileThemeCss } from '@link-foundation/ui-tokens/themes';

const palette = (light, dark) => `
${light} { --color-surface: #f6f7f4; }
@media (prefers-color-scheme: dark) {
  ${dark} { --color-surface: #141a18; }
}`;

async function checkPalettes(page) {
  const root = page.locator('html');
  for (const [scheme, host, glass] of [
    ['light', '#f6f7f4', '#e9f2fa'],
    ['dark', '#141a18', '#0b1626'],
  ]) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [theme, color] of [
      [null, host],
      ['app', host],
      ['glass', glass],
    ]) {
      await root.evaluate((element, theme) => {
        if (theme === null) {
          element.removeAttribute('data-theme');
        } else {
          element.setAttribute('data-theme', theme);
        }
      }, theme);
      await expect(root).toHaveCSS('--color-surface', color);
    }
  }
  await root.evaluate((element) =>
    element.setAttribute('data-scheme', 'light')
  );
  await expect(root).toHaveCSS('--color-surface', '#e9f2fa');
}

for (const [name, hostCss] of [
  [
    'scoped to the app theme',
    palette(
      ":root:not([data-theme]), :root[data-theme='app']",
      ":root:not([data-theme]):not([data-scheme='light']), :root[data-theme='app']:not([data-scheme='light'])"
    ),
  ],
  [
    'with zero specificity',
    palette(':where(:root)', ":where(:root:not([data-scheme='light']))"),
  ],
]) {
  test(`the glass theme wins against an unlayered host palette ${name}`, async ({
    page,
  }) => {
    const glassCss = compileThemeCss(await loadTheme('glass'));
    await page.setContent(`<html data-scheme="system"><head>
      <style>${glassCss}</style><style>${hostCss}</style>
    </head></html>`);
    await checkPalettes(page);
  });
}

test('named layers order the glass theme between host defaults and overrides', async ({
  page,
}) => {
  const glassCss = compileThemeCss(await loadTheme('glass'), {
    layer: 'theme',
  });
  const hostCss = palette(':root', ":root:not([data-scheme='light'])");
  await page.setContent(`<html data-scheme="system"><head>
    <style>@layer app-defaults, theme, app-overrides;</style>
    <style>@layer app-overrides { .override { --color-surface: #112233; } }</style>
    <style>${glassCss}</style>
    <style>@layer app-defaults { ${hostCss} }</style>
  </head></html>`);
  await checkPalettes(page);

  const root = page.locator('html');
  await root.evaluate((element) => element.classList.add('override'));
  await expect(root).toHaveCSS('--color-surface', '#112233');
});
