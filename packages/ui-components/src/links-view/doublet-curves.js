import {
  aligned,
  legacyApproach,
  legacyAxes,
  legacyHalf,
} from './legacy-geometry.js';
import {
  add,
  sub,
  scale,
  distance,
  segmentLength,
  cubicPoint,
  cubicDerivative,
  lerp,
} from './geometry.js';
import { rotate, unit } from './doublet-layout.js';

function direction(pair, id, positions, o) {
  const m = positions.get(id),
    [s, t] = pair;
  const incoming = s && s !== id ? unit(sub(m, positions.get(s))) : null;
  const outgoing = t && t !== id ? unit(sub(positions.get(t), m)) : null;
  if (incoming && outgoing) {
    // Cancelled chords (both references on one side, as in `2 2` and `1 1`)
    // turn a quarter from the chord that runs from the higher ID to the lower
    // one, so links that reference each other share a single middle direction.
    const [high, low] = s > id ? [s, id] : [id, s];
    const across = rotate(
      unit(sub(positions.get(low), positions.get(high))),
      90
    );
    return unit(add(incoming, outgoing), across);
  }
  if (incoming || outgoing) {
    return rotate(incoming ?? outgoing, o.bulge);
  }
  const outward = unit(m, rotate({ x: 1, y: 0 }, o.rotation));
  return o.bendMode === 'rotate' ? rotate(outward, o.bulge) : outward;
}
function endDirection(chord, tangent, o, side, same, turn) {
  if (o.geometryProfile === 'legacy') {
    return legacyApproach(chord, tangent, o, side, same, turn);
  }
  const a = (Math.atan2(chord.y, chord.x) * 180) / Math.PI;
  const mid = (Math.atan2(tangent.y, tangent.x) * 180) / Math.PI;
  // The mirror end (a lens for two references to one link), in degrees from
  // the chord. Fixed angles turn the chord to the same side as this mirror.
  const offset = a - mid;
  const mirror =
    same && o.lens
      ? Math.sin((offset * Math.PI) / 180) < 0
        ? -45
        : 45
      : offset;
  if (o.angles === 'mirror') {
    return rotate(chord, mirror + turn);
  }
  const across = chord.x * tangent.y - chord.y * tangent.x;
  if (o.bendMode === 'curve' && Math.abs(across) < 1e-10) {
    return rotate(chord, turn);
  }
  const toward = Math.sin((mirror * Math.PI) / 180) < 0 ? -1 : 1;
  return rotate(
    chord,
    toward * (side === 0 ? o.sourceAngle : o.targetAngle) + turn
  );
}
function referenceChord(axes, side, m, end, dir) {
  return axes
    ? axes.chords[side]
    : unit(side === 0 ? sub(m, end) : sub(end, m), dir);
}

function half(input) {
  const { m, dir, ref, id, side, pair, positions, o, turn, n, axes } = input;
  if (axes && (!ref || ref === id)) {
    return legacyHalf(input);
  }
  const sign = side === 0 ? -1 : 1;
  if (ref === id) {
    const radius = (n === 1 ? 1.25 : 0.8) * o.loop;
    const width =
      o.bendMode === 'curve' ? Math.exp((o.bulge + o.loopBend) / 180) : 1;
    const along = scale(dir, radius),
      sideways = scale(rotate(dir, 90), radius * width);
    return side === 0
      ? { p0: m, c1: add(m, rotate(sideways, turn)), c2: sub(m, along), p3: m }
      : { p0: m, c1: add(m, along), c2: sub(m, rotate(sideways, turn)), p3: m };
  }
  const end =
    ref === 0
      ? add(m, scale(dir, sign * (n === 1 ? 0.9 : 0.42) * o.free))
      : positions.get(ref);
  const chord = referenceChord(axes, side, m, end, dir);
  const handle = o.tension * distance(m, end);
  const endDir =
    ref === 0
      ? rotate(dir, turn)
      : endDirection(chord, dir, o, side, pair[0] === pair[1], turn);
  if (axes) {
    input.endDirections[side] = endDir;
  }
  return side === 0
    ? {
        p0: end,
        c1: add(end, scale(endDir, handle)),
        c2: sub(m, scale(dir, handle)),
        p3: m,
      }
    : {
        p0: m,
        c1: add(m, scale(dir, handle)),
        c2: sub(end, scale(endDir, handle)),
        p3: end,
      };
}

/** Every link owns its middle, including self-reference and free ends. */
export function doubletCurves(pairs, positions, o) {
  const curves = pairs.map((pair, i) => {
    const id = i + 1,
      m = positions.get(id),
      axes =
        o.geometryProfile === 'legacy'
          ? legacyAxes(pair, id, positions, o)
          : null,
      dir = axes?.dir ?? direction(pair, id, positions, o);
    const turns = o.links[id]?.turns ?? [0, 0];
    const endDirections = axes ? [] : undefined;
    const path = pair.map((ref, side) =>
      half({
        m,
        axes,
        endDirections,
        dir,
        ref,
        id,
        side,
        pair,
        positions,
        o,
        turn: turns[side],
        n: pairs.length,
      })
    );
    // Ends at another link's middle; their start/end gaps back off along the
    // end tangent when fitted.
    const references = pair.map((ref) => ref !== 0 && ref !== id);
    return {
      id,
      middle: m,
      direction: dir,
      path,
      references,
      ...(axes ? { ends: pair, endDirections } : {}),
    };
  });
  if (o.geometryProfile === 'legacy') {
    if (o.bendMode === 'curve' && o.angles === 'fixed') {
      bendLegacyOverlaps(curves);
    }
  } else {
    bendOverlaps(curves, pairs, o);
  }
  return curves;
}
// Test the neutral middle tangent, independent of edited handles. Collinear
// spans can overlap even when their endpoints have different link IDs.
function bendLegacyOverlaps(curves) {
  const straight = [];
  for (const { id, direction, path, references, endDirections } of curves) {
    path.forEach((s, side) => {
      if (!references[side]) {
        return;
      }
      const chord = sub(s.p3, s.p0);
      const span = Math.hypot(chord.x, chord.y);
      const axis = unit(chord);
      if (!span || !aligned(direction, axis)) {
        return;
      }
      straight.push({ id, s, side, axis, span, endDirections });
    });
  }
  const bent = new Set();
  for (const [i, a] of straight.entries()) {
    const { axis, span } = a;
    const epsilon = span * 1e-9;
    for (let j = i + 1; j < straight.length; j++) {
      const b = straight[j];
      if (a.id === b.id) {
        continue;
      }
      const u = sub(b.s.p0, a.s.p0),
        v = sub(b.s.p3, a.s.p0);
      const across = (p) => Math.abs(axis.x * p.y - axis.y * p.x);
      if (across(u) > epsilon || across(v) > epsilon) {
        continue;
      }
      const x = u.x * axis.x + u.y * axis.y,
        y = v.x * axis.x + v.y * axis.y;
      if (
        Math.min(span, Math.max(x, y)) - Math.max(0, Math.min(x, y)) >
        epsilon
      ) {
        bent.add(a);
        bent.add(b);
      }
    }
  }
  for (const entry of bent) {
    const { endDirections, side } = entry;
    endDirections[side] = rotate(endDirections[side], 45);
    bendHandle(entry);
  }
}
function bendHandle({ s, side }) {
  const [end, handle] = side === 0 ? ['p0', 'c1'] : ['p3', 'c2'];
  s[handle] = add(s[end], rotate(sub(s[handle], s[end]), 45));
}
function bendOverlaps(curves, pairs, o) {
  // A neutral collinear half is identified geometrically, independent of IDs.
  const seen = new Map();
  curves.forEach((curve, i) =>
    curve.path.forEach((s, side) => {
      const ref = pairs[i][side];
      if (!ref || ref === i + 1 || o.links[i + 1]?.turns[side]) {
        return;
      }
      const chord = sub(s.p3, s.p0),
        a = sub(s.c1, s.p0),
        b = sub(s.c2, s.p0);
      if (
        Math.abs(chord.x * a.y - chord.y * a.x) > 1e-9 ||
        Math.abs(chord.x * b.y - chord.y * b.x) > 1e-9
      ) {
        return;
      }
      const key = [Math.min(i + 1, ref), Math.max(i + 1, ref)].join(':');
      const group = seen.get(key) ?? [];
      group.push({ s, side });
      seen.set(key, group);
    })
  );
  for (const group of seen.values()) {
    if (group.length < 2) {
      continue;
    }
    group.forEach(bendHandle);
  }
}

/** Bounded arc-length inversion using the shared quadrature. */
export function parameterAtDistance(s, length) {
  const total = segmentLength(s);
  if (length <= 0 || total === 0) {
    return 0;
  }
  if (length >= total) {
    return 1;
  }
  let lo = 0,
    hi = 1,
    t = length / total;
  for (let i = 0; i < 32; i++) {
    const error = segmentLength(s, t) - length;
    if (Math.abs(error) < 1e-9) {
      break;
    }
    if (error > 0) {
      hi = t;
    } else {
      lo = t;
    }
    const d = cubicDerivative(s, t),
      speed = Math.hypot(d.x, d.y),
      next = t - error / speed;
    t = next > lo && next < hi ? next : (lo + hi) / 2;
  }
  return t;
}
export function splitCubic(s, t) {
  const a = lerp(s.p0, s.c1, t),
    b = lerp(s.c1, s.c2, t),
    c = lerp(s.c2, s.p3, t);
  const d = lerp(a, b, t),
    e = lerp(b, c, t),
    m = lerp(d, e, t);
  return [
    { p0: s.p0, c1: a, c2: d, p3: m },
    { p0: m, c1: e, c2: c, p3: s.p3 },
  ];
}
export function trimCubic(s, start, end) {
  const length = segmentLength(s);
  if (start + end >= length || length < 1e-12) {
    return null;
  }
  if (start === 0 && end === 0) {
    return s;
  }
  const t0 = parameterAtDistance(s, start),
    t1 = parameterAtDistance(s, length - end);
  return splitCubic(splitCubic(s, t1)[0], t0 / t1)[1];
}

/** Sample along the uncut curve; out-of-range offsets extend its end tangent. */
export function curveAtDistance(path, length) {
  const lengths = path.map((s) => segmentLength(s)),
    total = lengths[0] + lengths[1];
  if (length < 0 || length > total) {
    const side = length < 0 ? 0 : 1,
      t = side === 0 ? 0 : 1,
      s = path[side];
    const dir = unit(cubicDerivative(s, t), unit(sub(s.p3, s.p0)));
    return {
      point: add(
        t === 0 ? s.p0 : s.p3,
        scale(dir, length < 0 ? length : length - total)
      ),
      direction: dir,
    };
  }
  const side = length <= lengths[0] ? 0 : 1,
    s = path[side];
  const t = parameterAtDistance(s, length - (side ? lengths[0] : 0));
  return {
    point: cubicPoint(s, t),
    direction: unit(cubicDerivative(s, t), unit(sub(s.p3, s.p0))),
  };
}
