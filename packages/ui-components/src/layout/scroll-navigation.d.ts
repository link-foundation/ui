/// <reference lib="dom" />

export type ScrollNavigationActive =
  | string
  | null
  | ((link: HTMLAnchorElement) => boolean);
export function attachScrollNavigation(
  scroller: HTMLElement,
  options?: {
    content?: HTMLElement;
    kind?: 'page' | 'section';
    linkSelector?: string;
    active?: ScrollNavigationActive;
  }
): {
  refresh(): void;
  setActive(active?: ScrollNavigationActive): void;
  disconnect(): void;
};
