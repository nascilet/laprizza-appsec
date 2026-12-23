// VIS08: a small text label that always faces the camera (station markers,
// oven occupancy). Drawn on a canvas; without a 2D canvas (tests) it stays
// an empty sprite.

import { CanvasTexture, SRGBColorSpace, Sprite, SpriteMaterial } from 'three';

import { canvas2d } from '../canvas-2d';

const WIDTH = 512;
const HEIGHT = 128;

export class LabelSprite {
  readonly sprite: Sprite;
  private readonly material: SpriteMaterial;
  private readonly texture: CanvasTexture | null;
  private readonly context: CanvasRenderingContext2D | null;
  private text = '';

  constructor(private readonly accent: string, height = 0.22) {
    const context = canvas2d(WIDTH, HEIGHT);
    this.context = context;
    if (context) {
      this.texture = new CanvasTexture(context.canvas);
      this.texture.colorSpace = SRGBColorSpace;
    } else {
      this.texture = null;
    }

    this.material = new SpriteMaterial({ map: this.texture, transparent: true, depthTest: false });
    this.sprite = new Sprite(this.material);
    this.sprite.scale.set(height * (WIDTH / HEIGHT), height, 1);
    this.sprite.renderOrder = 10;
    this.sprite.name = 'playback-label';
  }

  setLines(title: string, detail: string): void {
    const text = `${title}\n${detail}`;
    if (text === this.text) {
      return;
    }
    this.text = text;
    const context = this.context;
    if (!context || !this.texture) {
      return;
    }

    context.clearRect(0, 0, WIDTH, HEIGHT);
    context.fillStyle = 'rgba(20, 20, 24, 0.82)';
    roundRect(context, 4, 4, WIDTH - 8, HEIGHT - 8, 22);
    context.fill();
    context.fillStyle = this.accent;
    context.fillRect(4, 4, 14, HEIGHT - 8);

    context.fillStyle = '#ffffff';
    context.font = '600 40px sans-serif';
    context.textBaseline = 'middle';
    context.fillText(title, 36, 42, WIDTH - 52);
    context.fillStyle = '#d9d9de';
    context.font = '32px sans-serif';
    context.fillText(detail, 36, 90, WIDTH - 52);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.sprite.removeFromParent();
    this.texture?.dispose();
    this.material.dispose();
  }
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}
