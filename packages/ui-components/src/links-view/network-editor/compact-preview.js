import { button, element } from './dom.js';

/** Mount immediately before the stacked controls. */
export function mountCompactPreview(
  controls,
  {
    original,
    svg,
    media = '(max-width: 900px)',
    offset = 0,
    label = 'Live preview',
  }
) {
  const doc = controls.ownerDocument;
  const win = doc.defaultView;
  const stacked = win.matchMedia(media);
  const dock = element(doc, 'div');
  dock.className = 'network-compact-preview';
  Object.assign(dock.style, { position: 'sticky', height: '0', zIndex: '1' });
  const content = element(doc, 'div', undefined, dock);
  Object.assign(content.style, {
    background: 'Canvas',
    color: 'CanvasText',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
  });
  const image = element(doc, 'img');
  image.alt = label;
  Object.assign(image.style, {
    height: 'min(20vh, 160px)',
    minWidth: '0',
    maxWidth: '60%',
    objectFit: 'contain',
  });
  let expanded = true;
  const toggle = button(doc, content, label, () => {
    expanded = !expanded;
    render();
  });
  Object.assign(toggle.style, { minHeight: '32px', overflowWrap: 'anywhere' });
  function render() {
    toggle.setAttribute('aria-expanded', String(expanded));
    if (expanded) {
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      content.prepend(image);
    } else {
      image.remove();
    }
  }
  function hide() {
    if (doc.activeElement === toggle) {
      original.focus({ preventScroll: true });
    }
    dock.remove();
  }
  function refresh() {
    if (
      !stacked.matches ||
      !svg ||
      original.getBoundingClientRect().bottom > offset
    ) {
      hide();
    } else if (!dock.parentNode) {
      render();
      controls.before(dock);
    }
  }
  function update(nextSvg, nextOffset = offset) {
    svg = nextSvg;
    offset = nextOffset;
    dock.style.top = `${offset}px`;
    if (dock.parentNode && expanded && svg) {
      render();
    }
    refresh();
  }
  stacked.addEventListener('change', refresh);
  win.addEventListener('scroll', refresh, { passive: true, capture: true });
  win.addEventListener('resize', refresh);
  update(svg);
  return {
    update,
    dispose() {
      stacked.removeEventListener('change', refresh);
      win.removeEventListener('scroll', refresh, true);
      win.removeEventListener('resize', refresh);
      hide();
    },
  };
}
