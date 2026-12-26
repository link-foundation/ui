// Run node examples/themes/composer-preview.mjs > preview.html to view the composed skin.
// Pass --standalone to reproduce the missing host palette.
import { loadTheme } from '@link-foundation/ui/themes';
import { compileThemeCss } from '@link-foundation/ui/tokens/themes';
const css = compileThemeCss(
  await loadTheme(
    'composer-glass-soft',
    process.argv.includes('--standalone') ? undefined : { basePalette: 'base' }
  )
);
console.log(`<!doctype html><html data-theme="composer-glass-soft" data-scheme="dark" data-contrast="normal"><meta charset=utf-8><style>${css}
html{font:18px system-ui;background:var(--color-surface);color:var(--color-on-surface)}
body{margin:32px}div{border:2px solid var(--color-outline);border-radius:var(--composer-radius);padding:16px;display:flex;align-items:center;justify-content:space-between}
strong{background:var(--color-primary);color:var(--color-on-primary);padding:8px 18px;border-radius:8px}
</style><p>Composer glass soft · Dark · Normal contrast</p><div>Write a message… <strong>Send</strong></div>`);
