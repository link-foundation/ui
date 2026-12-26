import { test, expect } from '@playwright/test';
import { listThemes, loadTheme } from '@link-foundation/ui/themes';
import { compileThemeCss } from '@link-foundation/ui/tokens/themes';

async function computed(page, theme) {
  return page.evaluate(
    ({ id, css }) => {
      const root = document.documentElement;
      root.dataset.theme = id;
      document.querySelector('style').textContent = css;
      const styles = window.getComputedStyle(root);
      const value = (name) => styles.getPropertyValue(`--${name}`).trim();
      const results = [];
      for (const scheme of ['light', 'dark']) {
        root.dataset.scheme = scheme;
        for (const contrast of ['normal', 'more']) {
          root.dataset.contrast = contrast;
          results.push({
            colors: [
              'primary',
              'on-primary',
              'surface',
              'on-surface',
              'on-surface-variant',
              'outline',
            ].map((role) => value(`color-${role}`)),
            radius: value('chat-style-radius') || value('composer-radius'),
            opacity: value('composer-opacity'),
          });
        }
      }
      return results;
    },
    { id: theme.id, css: compileThemeCss(theme) }
  );
}

test('overlays inherit normal colors and retain component and high contrast overrides', async ({
  page,
}) => {
  await page.setContent('<style></style>');
  const base = await computed(page, await loadTheme('base'));
  expect(base[0].colors).not.toEqual(base[2].colors);
  const overlays = listThemes({ metadata: true }).filter(
    (entry) => entry.kind === 'overlay'
  );
  expect(overlays).toHaveLength(7);
  for (const { id } of overlays) {
    const alone = await computed(page, await loadTheme(id));
    const composed = await computed(
      page,
      await loadTheme(id, { basePalette: 'base' })
    );
    for (const [i, original] of alone.entries()) {
      expect(original.radius, id).toBeTruthy();
      if (id.startsWith('composer-')) {
        expect(original.opacity, id).toBeTruthy();
      }
      if (i % 2 === 0) {
        expect(original.colors, id).toEqual(Array(6).fill(''));
      }
      expect(composed[i].colors, id).not.toContain('');
      expect(composed[i], id).toEqual({
        ...original,
        colors: i % 2 ? original.colors : base[i].colors,
      });
    }
  }
});
