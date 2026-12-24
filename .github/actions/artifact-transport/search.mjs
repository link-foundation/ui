import { glob, hasMagic } from 'glob';
import { homedir } from 'node:os';
import path from 'node:path';

// Keep the search roots even for unmatched globs. Uploading just one shard
// must preserve the same paths as uploading every matching directory.
export function artifactSearch(input) {
  const roots = [];
  const patterns = [];
  for (const raw of input.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const exclude = line.startsWith('!');
    const value = exclude ? line.slice(1) : line;
    const absolute = path.resolve(value.replace(/^~(?=\/|$)/, () => homedir()));
    if (!exclude) {
      let root = absolute;
      while (hasMagic(root, { windowsPathsNoEscape: true })) {
        root = path.dirname(root);
      }
      roots.push(root);
    }
    patterns.push({ exclude, absolute });
  }
  return {
    getSearchPaths: () => roots,
    async glob() {
      const files = new Set();
      for (const { exclude, absolute } of patterns) {
        const matches = await glob([absolute, path.join(absolute, '**/*')], {
          absolute: true,
          nodir: true,
          dot: false,
          follow: true,
          windowsPathsNoEscape: true,
        });
        for (const file of matches) {
          if (exclude) {
            files.delete(file);
          } else {
            files.add(file);
          }
        }
      }
      return [...files].sort();
    },
  };
}
