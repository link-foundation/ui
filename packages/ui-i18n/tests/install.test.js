import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { it, expect } from 'test-anywhere';

it('ships the pinned lino-i18n runtime sources unchanged', () => {
  const upstream = import.meta.resolve('lino-i18n/browser');
  for (const module of ['compatibility', 'format', 'i18n', 'intl']) {
    const source = new URL(`./${module}.js`, upstream);
    const copy = new URL(
      `../src/vendor/lino-i18n/${module}.js`,
      import.meta.url
    );
    expect(readFileSync(copy, 'utf8').replaceAll('\r\n', '\n')).toBe(
      readFileSync(source, 'utf8')
    );
  }
});
