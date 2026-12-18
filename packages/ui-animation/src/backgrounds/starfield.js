import { seededRandom } from '../random.js';
import { mountLayer, changed, clamp, bounded, radians } from './common.js';
import { sprite } from './sprites.js';

const defaults = {
  count: 160,
  seed: 224,
  shape: 'dot',
  size: 2,
  sizeSpread: 0.5,
  color: '#ffffff',
  hueSpread: 0,
  brightness: 1,
  glow: 0,
  glowColor: '#ffffff',
  twinkleRate: 1,
  twinkleDepth: 0.3,
  rotation: 0,
  spin: 0,
  motion: 'still',
  direction: 90,
  speed: 20,
  streak: 0,
  blend: 'normal',
  random: seededRandom,
  layout: undefined,
  transform: undefined,
  createSprites: undefined,
};
const looks = ['shape', 'size', 'color', 'hueSpread', 'glow', 'glowColor'];

function placeStars(options, area) {
  const random = options.random(options.seed);
  const count = Math.min(
    6000,
    Math.round(
      (clamp(options.count, 0, 3000) * area.width * area.height) / (1920 * 1080)
    )
  );
  if (options.layout) {
    return options
      .layout({ ...area, count, random, options })
      .slice(0, 6000)
      .map((star) => ({ depth: 1, phase: 0, size: 0, ...star }));
  }
  return Array.from({ length: count }, () => ({
    x: random(),
    y: random(),
    depth: 0.2 + random() * 0.8,
    phase: random() * Math.PI * 2,
    size: random(),
    hue: Math.floor(random() * 9),
  }));
}

function createLayer(canvas, win, ctx) {
  let o,
    area,
    stars = [],
    sprites = [],
    dirty = true,
    twinkleClock = 0,
    rotationClock = 0;
  const rebuild = () => {
    sprites = o.createSprites
      ? o.createSprites({ canvas, options: o, dpr: area.dpr })
      : Array.from({ length: 9 }, (_, i) =>
          sprite(canvas, win, o, area.dpr, (i / 4 - 1) * o.hueSpread)
        );
    dirty = false;
  };
  function advance(star, dt) {
    const speed = o.speed * star.depth;
    if (o.motion === 'drift') {
      star.x =
        (star.x +
          (Math.cos(radians(o.direction)) * speed * dt) / area.width +
          1) %
        1;
      star.y =
        (star.y +
          (Math.sin(radians(o.direction)) * speed * dt) / area.height +
          1) %
        1;
    } else if (o.motion === 'warp') {
      star.x = (0.5 + (star.x - 0.5) * (1 + (speed * dt) / 200) + 1) % 1;
      star.y = (0.5 + (star.y - 0.5) * (1 + (speed * dt) / 200) + 1) % 1;
    } else if (o.motion === 'orbit') {
      const x = (star.x - 0.5) * area.width,
        y = (star.y - 0.5) * area.height;
      const angle = (speed * dt) / Math.max(40, Math.hypot(x, y));
      star.x = 0.5 + (x * Math.cos(angle) - y * Math.sin(angle)) / area.width;
      star.y = 0.5 + (x * Math.sin(angle) + y * Math.cos(angle)) / area.height;
    }
  }
  function drawStar(star, item, still) {
    const size = item.size * (star.scale ?? 1 - o.sizeSpread * star.size);
    const stretch =
      star.stretch ?? 1 + (still ? 0 : (o.streak * o.speed) / 400);
    const width = size * stretch;
    ctx.globalAlpha = clamp(
      star.opacity ??
        o.brightness *
          (1 -
            o.twinkleDepth *
              (0.5 + 0.5 * Math.sin(twinkleClock * Math.PI * 2 + star.phase))),
      0,
      1
    );
    ctx.save();
    ctx.translate(star.x * area.width, star.y * area.height);
    ctx.rotate(radians((star.rotation ?? o.rotation) + rotationClock));
    ctx.drawImage(
      item.image,
      -(star.centerStretch ? width : size) / 2,
      -size / 2,
      width,
      size
    );
    ctx.restore();
  }
  return {
    update(next, before) {
      o = bounded(next, {
        count: [0, 3000],
        size: [0.5, 24],
        sizeSpread: [0, 1],
        hueSpread: [0, 180],
        brightness: [0, 1],
        glow: [0, 40],
        twinkleRate: [0, 5],
        twinkleDepth: [0, 1],
        rotation: [0, 180],
        spin: [-180, 180],
        direction: [0, 360],
        speed: [0, 400],
        streak: [0, 20],
      });
      dirty ||=
        changed(next, before, looks) ||
        next.createSprites !== before.createSprites ||
        (o.createSprites && next.sizeSpread !== before.sizeSpread);
      if (
        area &&
        changed(next, before, ['count', 'seed', 'random', 'layout'])
      ) {
        stars = placeStars(o, area);
      }
      return changed(
        next,
        before,
        Object.keys(defaults).filter(
          (key) => !['twinkleRate', 'spin', 'direction'].includes(key)
        )
      );
    },
    resize(next, old) {
      area = next;
      if (!old || changed(next, old, ['width', 'height'])) {
        stars = placeStars(o, area);
      }
      dirty ||= !old || next.dpr !== old.dpr;
    },
    draw(dt, frame) {
      if (dirty) {
        rebuild();
      }
      const { still } = frame;
      twinkleClock += dt * o.twinkleRate;
      rotationClock += dt * o.spin;
      ctx.globalCompositeOperation =
        { normal: 'source-over', add: 'lighter', screen: 'screen' }[o.blend] ??
        'source-over';
      for (const [index, point] of stars.entries()) {
        if (dt && area.width && area.height) {
          advance(point, dt);
        }
        const star = o.transform
          ? { ...point, ...o.transform({ ...point }, frame, index) }
          : point;
        const item = sprites[star.sprite ?? star.hue] ?? sprites[0];
        if (!item) {
          continue;
        }
        drawStar(star, item, still);
      }
    },
  };
}

function create(canvas, win, options, grouped = false) {
  const initial = grouped ? options.layers : [options];
  const ctx = canvas.getContext('2d');
  if (!ctx || (!win.Path2D && initial.some((layer) => !layer.createSprites))) {
    return null;
  }
  const layers = initial.map(() => createLayer(canvas, win, ctx));
  let time = 0;
  return {
    defaults: grouped ? {} : defaults,
    update(next, before) {
      if (!grouped) {
        return layers[0].update(next, before);
      }
      let visual = false;
      layers.forEach((layer, index) => {
        if (next.layers[index] !== before.layers?.[index]) {
          visual =
            layer.update(next.layers[index], before.layers?.[index] ?? {}) ||
            visual;
        }
      });
      return visual;
    },
    resize(next, old) {
      for (const layer of layers) {
        layer.resize(next, old);
      }
    },
    draw(dt, { width, height, dpr, ratio, still }) {
      if (still) {
        dt = 0;
      }
      time += dt;
      const frame = Object.freeze({ width, height, dpr, still, time, dt });
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      for (const layer of layers) {
        layer.draw(dt, frame);
      }
    },
  };
}

/** Composite ordered star layers with one backing store and one clock. */
export function mountGroup(canvas, layers, options = {}) {
  let current = layers.map((layer) => ({ ...defaults, ...layer }));
  const handle = mountLayer(
    canvas,
    { ...options, layers: current },
    (target, win, initial) => create(target, win, initial, true)
  );
  return {
    ...handle,
    updateLayer(index, partial) {
      if (!Number.isInteger(index) || index < 0 || index >= current.length) {
        throw new RangeError('Invalid star layer index');
      }
      current = current.slice();
      current[index] = { ...current[index], ...partial };
      handle.update({ layers: current });
    },
  };
}

/** Mount one independent star layer. */
export const mount = (canvas, options = {}) =>
  mountLayer(canvas, options, create);
