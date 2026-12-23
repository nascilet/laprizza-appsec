// Unit tests run in jsdom, which has no 2D canvas: getContext answers null
// (as a browser that refuses one would) instead of logging "not implemented",
// so the textures drawn in code are simply left out.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
