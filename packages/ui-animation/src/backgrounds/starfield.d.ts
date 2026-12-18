import type { CommonOptions, LayerHandle, RandomSource } from './common.d.ts';
export interface StarLayoutPoint {
  /** Position relative to the CSS width and height. */
  x: number;
  y: number;
  depth?: number;
  phase?: number;
  size?: number;
  sprite?: number;
  /** Optional authored scale, alpha and angle in degrees. */
  scale?: number;
  /** Width multiplier after scale. Overrides the layer streak. */
  stretch?: number;
  /** Centre the full width on the point instead of anchoring the original left edge. */
  centerStretch?: boolean;
  opacity?: number;
  rotation?: number;
}
export interface StarSprite {
  image: CanvasImageSource;
  /** Destination size in CSS pixels before applying the star's scale. */
  size: number;
}
export interface StarFrame {
  /** Active time and frame delta in seconds. */
  time: number;
  dt: number;
  width: number;
  height: number;
  dpr: number;
  still: boolean;
}
export interface StarfieldOptions extends CommonOptions {
  transform?: (
    star: Readonly<StarLayoutPoint>,
    frame: Readonly<StarFrame>,
    index: number
  ) => Partial<StarLayoutPoint>;
  seed?: number | string;
  random?: RandomSource;
  count?: number;
  layout?: (input: {
    count: number;
    width: number;
    height: number;
    dpr: number;
    random: () => number;
    options: StarfieldOptions;
  }) => readonly StarLayoutPoint[];
  createSprites?: (input: {
    canvas: HTMLCanvasElement;
    dpr: number;
    options: StarfieldOptions;
  }) => readonly StarSprite[];
  shape?:
    | 'dot'
    | 'soft-dot'
    | 'ring'
    | 'square'
    | 'diamond'
    | 'cross'
    | 'cross-x'
    | 'star-4'
    | 'star-5'
    | 'star-6'
    | 'sparkle'
    | 'telescope-flare';
  size?: number;
  sizeSpread?: number;
  color?: string;
  hueSpread?: number;
  brightness?: number;
  glow?: number;
  glowColor?: string;
  twinkleRate?: number;
  twinkleDepth?: number;
  rotation?: number;
  spin?: number;
  motion?: 'still' | 'drift' | 'warp' | 'orbit';
  direction?: number;
  speed?: number;
  streak?: number;
  blend?: 'normal' | 'add' | 'screen';
}
export function mount(
  canvas: HTMLCanvasElement,
  options?: StarfieldOptions
): LayerHandle<StarfieldOptions>;

export type StarLayerOptions = Omit<StarfieldOptions, keyof CommonOptions>;
export interface StarGroupHandle extends LayerHandle<CommonOptions> {
  updateLayer(index: number, partial: StarLayerOptions): void;
}
export function mountGroup(
  canvas: HTMLCanvasElement,
  layers: readonly StarLayerOptions[],
  options?: CommonOptions
): StarGroupHandle;
