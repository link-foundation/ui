/** @typedef {import('./screenshot.d.ts').Screenshot} Screenshot */

function pixels({ width, height, data }) {
  if (
    !Number.isSafeInteger(width) ||
    width < 1 ||
    !Number.isSafeInteger(height) ||
    height < 1 ||
    !(data instanceof Uint8Array || data instanceof Uint8ClampedArray) ||
    data.length !== width * height * 4
  ) {
    throw new TypeError(
      'Expected positive integer dimensions and four bytes per pixel'
    );
  }
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

/** @param {Screenshot} expected @param {Screenshot} actual */
export function differentPixels(expected, actual) {
  const a = pixels(expected);
  const b = pixels(actual);
  if (expected.width !== actual.width || expected.height !== actual.height) {
    throw new RangeError('Screenshot dimensions differ');
  }
  let count = 0;
  for (let i = 0; i < a.byteLength; i += 4) {
    if (a.getUint32(i) !== b.getUint32(i)) {
      count++;
    }
  }
  return count;
}

// Merge identical runs on consecutive rows. Only the previous and current
// scanlines need to remain open, even for a photograph.
function* rectangles(view, width, height) {
  let open = new Map();
  for (let y = 0; y < height; y++) {
    const next = new Map();
    for (let x = 0; x < width; ) {
      const start = x;
      const color = view.getUint32(4 * (width * y + x));
      do {
        x++;
      } while (x < width && view.getUint32(4 * (width * y + x)) === color);
      if (!(color & 255)) {
        continue;
      }
      const previous = open.get(start);
      if (previous?.color === color && previous.end === x) {
        open.delete(start);
        next.set(start, previous);
      } else {
        next.set(start, { start, end: x, color, top: y });
      }
    }
    for (const run of open.values()) {
      yield { ...run, bottom: y };
    }
    open = next;
  }
  for (const run of open.values()) {
    yield { ...run, bottom: height };
  }
}

function paths(frame) {
  const view = pixels(frame);
  const chunks = [];
  const colors = new Map();
  function flush() {
    const batch = [];
    for (const [color, d] of colors) {
      const fill = (color >>> 8).toString(16).padStart(6, '0');
      const alpha = color & 255;
      const opacity = alpha === 255 ? '' : ` fill-opacity="${alpha / 255}"`;
      batch.push(`<path${opacity} fill="#${fill}" d="${d}"/>`);
    }
    // Flatten this batch now so concatenated path strings do not keep
    // millions of individual coordinate fragments alive until the end.
    chunks.push(batch.join(''));
    colors.clear();
  }
  let count = 0;
  for (const { start, end, top, bottom, color } of rectangles(
    view,
    frame.width,
    frame.height
  )) {
    const box = `M${start} ${top}h${end - start}v${bottom - top}H${start}Z`;
    colors.set(color, (colors.get(color) ?? '') + box);
    // Bound path complexity and the live palette for high-entropy frames.
    if (++count % 4096 === 0) {
      flush();
    }
  }
  flush();
  return chunks.join('');
}

/**
 * Encode recorded sizes as mutually exclusive vector layers. CSS queries
 * refer to the SVG image viewport in CSS pixels, independent of its viewBox.
 * @param {readonly Screenshot[]} frames
 * @returns {string}
 */
export function screenshotSvg(frames) {
  if (!frames.length) {
    throw new RangeError('Supply at least one screenshot');
  }
  const sizes = new Set();
  const rules = [];
  const layers = frames.map((frame, i) => {
    const content = paths(frame);
    const { width, height } = frame;
    const size = `${width}x${height}`;
    if (sizes.has(size)) {
      throw new RangeError(`Duplicate screenshot size ${size}`);
    }
    sizes.add(size);
    if (i) {
      rules.push(
        `@media (width:${width}px) and (height:${height}px){.capture0{display:none}.capture${i}{display:inline}}`
      );
    }
    return `<svg class="capture${i}"${i ? ' display="none"' : ''} width="100%" height="100%" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">${content}</svg>`;
  });
  const { width, height } = frames[0];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" shape-rendering="crispEdges">${rules.length ? `<style>${rules.join('')}</style>` : ''}${layers.join('')}</svg>`;
}
