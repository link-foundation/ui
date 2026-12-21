/** Row-major, straight-alpha sRGB bytes, as returned by getImageData. */
export interface Screenshot {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
}
/** First capture sets intrinsic size and fallback. Supply one per target size. */
export function screenshotSvg(frames: readonly Screenshot[]): string;
/** Throws on size mismatch. No tolerance or ignored channels. */
export function differentPixels(
  expected: Screenshot,
  actual: Screenshot
): number;
