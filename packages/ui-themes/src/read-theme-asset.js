import { readThemeAsset as fetchThemeAsset } from './read-theme-asset.browser.js';

/** Native ESM also reads installed assets from the filesystem. */
export async function readThemeAsset(url, path) {
  if (url.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return readFile(url, 'utf8');
  }
  return fetchThemeAsset(url, path);
}
