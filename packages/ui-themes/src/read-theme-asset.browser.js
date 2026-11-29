/** Fetch package-relative, emitted or inlined theme data. */
export async function readThemeAsset(url, path) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Cannot load theme data: ${response.status} ${path}`);
  }
  return response.text();
}
