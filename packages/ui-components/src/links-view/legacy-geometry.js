import { add, sub, scale, cubicPoint } from './geometry.js';
import { rotate, unit } from './doublet-layout.js';

// Pick the normal pointing away from the centre of the placement.
function outside(axis, out, away = { x: 0, y: 0 }) {
  const normal = rotate(axis, 90);
  const projection = (p) => p.x * out.x + p.y * out.y;
  return projection(add(away, normal)) >= projection(sub(away, normal))
    ? normal
    : scale(normal, -1);
}

// Keep the published gallery stable across runtimes. Editor curves use
// the historical outward projection even at floating-point ties.
function chordNormal(outgoing, out, id, positions, o) {
  const normal = rotate(outgoing, 90);
  const projection = normal.x * out.x + normal.y * out.y;
  if (
    o.bendMode === 'rotate' &&
    (o.layout === 'circle' || (o.layout === 'auto' && positions.size <= 4)) &&
    Math.abs(projection) < 1e-12
  ) {
    const slot = o.order ? o.order.indexOf(id) : id - 1;
    return slot < positions.size / 2 ? scale(normal, -1) : normal;
  }
  return outside(outgoing, out);
}

function isolatedBend(pair, o) {
  if (o.bendMode === 'rotate') {
    return o.bulge - 20;
  }
  return pair.some(Boolean) ? 0 : o.bulge / 2;
}

// A one-ulp difference in Math.hypot can reverse the reflected side for
// aligned chords. Spell out the editor's scaled two-component norm.
function chordUnit({ x, y }) {
  const max = Math.max(Math.abs(x), Math.abs(y));
  if (!max) {
    return { x: 1, y: 0 };
  }
  const ratio = Math.min(Math.abs(x), Math.abs(y)) / max;
  const length = max * Math.sqrt(1 + ratio * ratio);
  return length > 1e-12 ? scale({ x, y }, 1 / length) : { x: 1, y: 0 };
}

export function legacyAxes(pair, id, positions, o) {
  const m = positions.get(id);
  const { out } = m;
  const [source, target] = pair.map((ref) =>
    ref && ref !== id ? positions.get(ref) : null
  );
  const incoming = source && chordUnit(sub(m, source));
  const outgoing = target && chordUnit(sub(target, m));
  const axis = incoming || outgoing || rotate(out, 90);
  const both = pair.every(Boolean);
  let dir;
  if (incoming && outgoing) {
    dir = unit(
      add(incoming, outgoing),
      chordNormal(outgoing, out, id, positions, o)
    );
  } else if (incoming || outgoing) {
    dir = rotate(axis, o.bulge);
  } else {
    const bend = isolatedBend(pair, o);
    dir = rotate(axis, (both ? 45 : 0) + bend);
  }
  return {
    dir,
    chords: [incoming, outgoing],
    free: o.bendMode === 'curve' ? axis : dir,
    normal: outside(dir, out, pair[0] === id ? scale(dir, -1) : dir),
  };
}

const dot = (a, b) => a.x * b.x + a.y * b.y;
export const aligned = (dir, chord) => dot(dir, chord) > 1 - 1e-10;

export function legacyApproach(chord, dir, o, side, same, turn) {
  const reflection = sub(scale(chord, 2 * dot(dir, chord)), dir);
  const mirror = same && o.lens ? unit(add(reflection, chord)) : reflection;
  if (o.angles === 'mirror') {
    return rotate(mirror, turn);
  }
  const sign = chord.x * mirror.y - chord.y * mirror.x < 0 ? -1 : 1;
  const angle = side === 0 ? o.sourceAngle : o.targetAngle;
  const neutral = o.bendMode === 'curve' && aligned(dir, chord);
  return rotate(chord, sign * (angle - (neutral ? 30 : 0)) + turn);
}

export function legacyHalf({
  m,
  dir,
  axes,
  side,
  ref,
  pair,
  o,
  turn,
  n,
  endDirections,
}) {
  const start = side === 0;
  const sign = start ? -1 : 1;
  let end, handle, middle;
  if (!ref) {
    const length = (n === 1 ? 0.9 : 0.42) * o.free;
    endDirections[side] = rotate(axes.free, turn);
    const offset = scale(endDirections[side], sign * length);
    end = add(m, offset);
    handle = add(m, scale(offset, 2 / 3));
    middle = length / 3;
  } else {
    const radius = (n === 1 ? 1.25 : 0.8) * o.loop;
    const width =
      o.bendMode === 'curve' ? Math.exp((o.bulge + o.loopBend) / 180) : 1;
    const normal = pair[0] === pair[1] ? rotate(dir, -sign * 90) : axes.normal;
    const angle =
      o.angles === 'fixed' ? (start ? o.sourceAngle : o.targetAngle) - 30 : 0;
    const tangent = rotate(
      normal,
      turn + (!start && o.bendMode === 'rotate' ? -angle : angle)
    );
    endDirections[side] = start ? tangent : scale(tangent, -1);
    end = m;
    handle = add(m, scale(tangent, radius * width));
    middle = (radius * Math.max(0.03, o.tension)) / 0.38;
  }
  const inner = add(m, scale(dir, sign * middle));
  return start
    ? { p0: end, c1: handle, c2: inner, p3: m }
    : { p0: m, c1: inner, c2: handle, p3: end };
}

// Historical endpoints already include the gap when measuring the artwork.
// Free ends stay at full length. Loop handles remain relative to the middle.
export function legacyPath(curve, o) {
  return curve.path.map((part, side) => {
    const ref = curve.ends[side];
    if (!ref) {
      return part;
    }
    const gap = o.links[curve.id]?.gaps[side] ?? o.gaps[side];
    const [end, handle] = side === 0 ? ['p0', 'c1'] : ['p3', 'c2'];
    const vector = sub(part[handle], part[end]);
    const axis = scale(curve.endDirections[side], side === 0 ? 1 : -1);
    const length =
      ref === curve.id
        ? Math.max(Math.hypot(vector.x, vector.y), gap + 0.01)
        : Math.hypot(vector.x, vector.y) + gap;
    return {
      ...part,
      [end]: add(part[end], scale(axis, gap)),
      [handle]: add(part[end], scale(axis, length)),
    };
  });
}

export function legacyBounds(curve, o) {
  const box = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };
  for (const part of legacyPath(curve, o)) {
    for (let i = 0; i <= 16; i++) {
      const { x, y } = cubicPoint(part, i / 16);
      box.minX = Math.min(box.minX, x);
      box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, y);
      box.maxY = Math.max(box.maxY, y);
    }
  }
  return box;
}
