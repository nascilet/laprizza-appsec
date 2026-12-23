// A 2D canvas of the given size to draw a texture on (its canvas is
// `context.canvas`), or null where there is none: outside a browser, or when
// the browser refuses one. Every texture drawn in code goes through here.
export function canvas2d(width: number, height = width): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    return canvas.getContext('2d');
  } catch {
    return null;
  }
}
