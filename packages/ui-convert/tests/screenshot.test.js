import { it, expect } from 'test-anywhere';
import {
  screenshotSvg,
  differentPixels,
} from '@link-foundation/ui/convert/screenshot';

function frame(width, height, bytes) {
  return { width, height, data: new Uint8Array(bytes) };
}

const red = [255, 0, 0, 255];
const one = frame(1, 1, red);
const four = frame(2, 2, [...red, ...red, ...red, ...red]);

it('coalesces horizontal and vertical runs into one scalable path', () => {
  const svg = screenshotSvg([four]);
  expect(svg.includes('viewBox="0 0 2 2"')).toBe(true);
  expect(svg.includes('fill="#ff0000" d="M0 0h2v2H0Z"')).toBe(true);
  expect(svg.includes('<image')).toBe(false);
});
it('keeps alpha, ignores transparent runs and selects exact dimensions', () => {
  const svg = screenshotSvg([
    one,
    frame(2, 1, [1, 2, 3, 128, 255, 255, 255, 0]),
  ]);
  expect(svg.includes('(width:2px) and (height:1px)')).toBe(true);
  expect(svg.includes('#010203')).toBe(true);
  expect(svg.includes('fill-opacity="0.50196')).toBe(true);
  expect(svg.includes('#ffffff')).toBe(false);
});
it('counts changed pixels once, including a one-byte alpha difference', () => {
  expect(differentPixels(one, one)).toBe(0);
  expect(differentPixels(one, frame(1, 1, [255, 0, 0, 254]))).toBe(1);
  expect(differentPixels(one, frame(1, 1, [0, 1, 1, 255]))).toBe(1);
  expect(() => differentPixels(one, four)).toThrow();
});
it('rejects missing, malformed and ambiguous captures', () => {
  for (const frames of [
    [],
    [one, one],
    [frame(0, 1, [])],
    [frame(0.5, 2, red)],
    [frame(1, 1, [])],
    [{ ...one, data: red }],
  ]) {
    expect(() => screenshotSvg(frames)).toThrow();
  }
});

it('preserves the last run across a full batch boundary', () => {
  const data = new Uint8Array(4097 * 4);
  for (let x = 0; x < 4097; x++) {
    data[x * 4] = x % 2;
    data[x * 4 + 3] = 255;
  }
  const svg = screenshotSvg([{ width: 4097, height: 1, data }]);
  expect(svg.includes('M4096 0h1v1H4096Z')).toBe(true);
  expect(svg.split('Z').length).toBe(4098);
});
