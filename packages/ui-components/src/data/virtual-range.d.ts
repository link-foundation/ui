export function listOffsets(input: {
  count: number;
  estimate: number;
  measured?: Map<number, number>;
}): Float64Array;
export function indexAt(offsets: Float64Array, y: number): number;
export function listRange(
  offsets: Float64Array,
  scrollTop: number,
  viewportHeight: number,
  overscan?: number
): { start: number; end: number };
export interface AnchorSnapshot {
  keys: string[];
  offsets: Float64Array;
  scrollTop: number;
}
export function anchorScrollTop(
  before: AnchorSnapshot,
  after: Omit<AnchorSnapshot, 'scrollTop'>,
  anchorKey: string
): number;
