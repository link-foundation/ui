export interface VirtualAnchor {
  getBoundingClientRect():
    | DOMRect
    | {
        x: number;
        y: number;
        top: number;
        right: number;
        bottom: number;
        left: number;
        width: number;
        height: number;
      };
  contextElement?: Element;
}
export interface PositionOptions {
  placement?: string;
  offset?: number;
  onUpdate?: (position: { x: number; y: number; placement: string }) => void;
}
export function positionFloating(
  anchor: Element | VirtualAnchor,
  floating: HTMLElement,
  options?: PositionOptions
): () => void;
export function createPositioner(
  dependencies?: object
): typeof positionFloating;
export function virtualAnchor(
  x: number,
  y: number,
  contextElement?: Element
): VirtualAnchor;
