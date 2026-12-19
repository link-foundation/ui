import { add, scale, distance } from './geometry.js';
import { force } from './layouts/force.js';
import { layered } from './layouts/layered.js';
import { buildNetwork } from './network-model.js';

export const radians = (degrees) => (degrees * Math.PI) / 180;
export const rotate = (p, degrees) => {
  const a = radians(degrees),
    c = Math.cos(a),
    s = Math.sin(a);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
};
export const unit = (p, fallback = { x: 1, y: 0 }) => {
  const d = Math.hypot(p.x, p.y);
  return d > 1e-12 ? scale(p, 1 / d) : fallback;
};

function dicePoint(i, n, columns) {
  const face = Math.floor(i / 6),
    count = Math.min(6, n - face * 6),
    index = i % 6;
  const pips = {
    1: [[0, 0]],
    2: [
      [-0.5, -0.5],
      [0.5, 0.5],
    ],
    3: [
      [-1, -1],
      [0, 0],
      [1, 1],
    ],
    4: [
      [-0.5, -0.5],
      [0.5, -0.5],
      [-0.5, 0.5],
      [0.5, 0.5],
    ],
    5: [
      [-1, -1],
      [1, -1],
      [0, 0],
      [-1, 1],
      [1, 1],
    ],
    6: [
      [-0.5, -1],
      [0.5, -1],
      [-0.5, 0],
      [0.5, 0],
      [-0.5, 1],
      [0.5, 1],
    ],
  }[count];
  const p = pips[index],
    cols = columns || Math.ceil(Math.sqrt(Math.ceil(n / 6)));
  const step = [2, 3, 5].includes(count) ? Math.SQRT2 : 1;
  return {
    x: p[0] / step + (face % cols) * 3,
    y: p[1] / step + Math.floor(face / cols) * 3,
  };
}
function place(layout, i, n, o) {
  const cols = o.columns || Math.ceil(Math.sqrt(n / o.layoutAspect));
  if (layout === 'circle') {
    const radius = n > 1 ? 1 / (2 * Math.sin(Math.PI / n)) : 0;
    const start = -Math.PI / 2;
    const a = (2 * Math.PI * i) / n + start;
    return { x: radius * Math.cos(a), y: radius * Math.sin(a) };
  }
  if (layout === 'dice') {
    return dicePoint(i, n, o.columns);
  }
  if (layout === 'cards') {
    return { x: i % 2 ? 0.7 : -0.7, y: Math.floor(i / 2) };
  }
  if (layout === 'spiral') {
    const a = i * Math.PI * (3 - Math.sqrt(5)),
      r = Math.sqrt(i);
    return { x: r * Math.cos(a), y: r * Math.sin(a) };
  }
  if (layout === 'layered') {
    return { x: i % cols, y: Math.floor(i / cols) };
  }
  const row = Math.floor(i / cols);
  return {
    x: (i % cols) + (layout === 'hex' ? (row % 2) / 2 : 0),
    y: row * (layout === 'hex' ? Math.sqrt(3) / 2 : 1),
  };
}

// A one-bit difference in platform trig can swap both ends of a lens.
// For small editor circles evaluate the sine and cosine series together
// with guard bits, rounding only the final coordinates to doubles. The
// rotation limit bounds the argument to four pi, so 48 terms suffice.
function circleAxis(angle) {
  const scale = 2 ** 128;
  const a = BigInt(Math.trunc(angle * scale));
  const negativeSquare = -a * a;
  let cosine = BigInt(scale);
  let sine = a;
  let c = cosine;
  let s = sine;
  for (let k = 2n; k <= 96n && (c || s); k += 2n) {
    c = ((c * negativeSquare) >> 256n) / (k * (k - 1n));
    s = ((s * negativeSquare) >> 256n) / (k * (k + 1n));
    cosine += c;
    sine += s;
  }
  return { x: Number(cosine) / scale, y: Number(sine) / scale };
}

// Keep the original unit vector. Reconstructing it from scaled coordinates
// can reverse the outward side on diametrically opposed references.
function legacyCircle(n, o) {
  const start =
    (n === 2 ? Math.PI : n === 4 ? (-3 * Math.PI) / 4 : -Math.PI / 2) +
    o.rotation * (Math.PI / 180);
  const axis =
    n <= 4 && o.bendMode === 'curve'
      ? circleAxis
      : (angle) => ({ x: Math.cos(angle), y: Math.sin(angle) });
  const radius = n > 1 ? (o.spread * 0.5) / axis(Math.PI / n).y : 0;
  return new Map(
    Array.from({ length: n }, (_, i) => {
      const angle = start + (2 * Math.PI * i) / n;
      const out = n === 1 ? rotate({ x: 0, y: -1 }, o.rotation) : axis(angle);
      return [
        o.order?.[i] ?? i + 1,
        {
          x: out.x * radius * o.layoutAspect,
          y: out.y * radius,
          out,
          circleSlot: i,
        },
      ];
    })
  );
}

function hexRings(n) {
  const points = [{ x: 0, y: 0 }];
  for (let r = 1; points.length < n; r++) {
    let x = -r / 2,
      y = -r;
    for (const [dx, dy] of [
      [1, 0],
      [0.5, 1],
      [-0.5, 1],
      [-1, 0],
      [-0.5, -1],
      [0.5, -1],
    ]) {
      for (let j = 0; j < r && points.length < n; j++) {
        points.push({ x, y: (y * Math.sqrt(3)) / 2 });
        x += dx;
        y += dy;
      }
    }
  }
  return points;
}

function hostPlaces(placement, n) {
  if (!Array.isArray(placement) || placement.length !== n) {
    throw new RangeError('Expected one placement per link');
  }
  const result = new Map();
  for (let i = 0; i < n; i++) {
    const { at, out } = placement[i] ?? {};
    if (
      ![at, out].every(
        (v) =>
          Array.isArray(v) &&
          v.length === 2 &&
          Number.isFinite(v[0]) &&
          Number.isFinite(v[1])
      ) ||
      !Math.hypot(...out)
    ) {
      throw new TypeError('Expected finite at and nonzero out vectors');
    }
    result.set(i + 1, { x: at[0], y: at[1], out: { x: out[0], y: out[1] } });
  }
  return result;
}

/** Layout coordinates precede the uniform box fit. Circle neighbours are one unit apart. */
export function doubletPlaces(pairs, o, placement) {
  const n = pairs.length;
  const layout = o.layout === 'auto' ? (n <= 4 ? 'circle' : 'hex') : o.layout;
  const legacy = o.geometryProfile === 'legacy';
  if (legacy && placement !== undefined) {
    return hostPlaces(placement, n);
  }
  if (legacy && layout === 'circle') {
    return legacyCircle(n, o);
  }
  const points =
    legacy && layout === 'hex'
      ? hexRings(n)
      : ['force', 'layered'].includes(layout)
        ? graphPlaces(pairs, layout, o)
        : Array.from({ length: n }, (_, i) => place(layout, i, n, o));
  if (layout === 'spiral') {
    normalizeSpacing(points);
  }
  const center = points.length
    ? scale(points.reduce(add, { x: 0, y: 0 }), 1 / n)
    : { x: 0, y: 0 };
  const order =
    layout === 'circle' && o.order ? o.order : points.map((_, i) => i + 1);
  if (legacy) {
    return new Map(
      points.map((p, i) => {
        const at = rotate(
          {
            x: (p.x - center.x) * o.spread * o.layoutAspect,
            y: (p.y - center.y) * o.spread,
          },
          o.rotation
        );
        const out =
          Math.hypot(at.x, at.y) > 1e-9
            ? unit(at)
            : rotate(
                { x: 0, y: -1 },
                i * 180 * (3 - Math.sqrt(5)) + o.rotation
              );
        return [i + 1, { ...at, out }];
      })
    );
  }
  return new Map(
    points.map((p, i) => [
      order[i],
      rotate(
        {
          x: (p.x - center.x) * o.spread * Math.sqrt(o.layoutAspect),
          y: ((p.y - center.y) * o.spread) / Math.sqrt(o.layoutAspect),
        },
        o.rotation
      ),
    ])
  );
}
function graphPlaces(pairs, layout, o) {
  const network = buildNetwork(
    pairs.map(([source, target], i) => ({ id: i + 1, source, target }))
  );
  const raw = (layout === 'force' ? force : layered)(network, {
    width: 300,
    height: 300,
    maxTicks: 100,
    distance: 40 * o.forceDistance,
    charge: -(35 / 0.6) * o.forceCharge,
    collisionRadius: o.forceCollision
      ? (node) =>
          20 *
          o.forceCollision *
          (1 + 0.4 * pairs[node.id - 1].filter((ref) => ref === node.id).length)
      : 0,
  });
  const points = pairs.map((_, i) => raw.get(i + 1));
  return normalizeSpacing(points);
}
// Normalize the nearest distinct pair to one layout unit.
function normalizeSpacing(points) {
  let nearest = Infinity;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d = distance(points[i], points[j]);
      if (d > 1e-9) {
        nearest = Math.min(nearest, d);
      }
    }
  }
  const k = Number.isFinite(nearest) ? 1 / nearest : 1;
  for (const p of points) {
    p.x *= k;
    p.y *= k;
  }
  return points;
}
