import {
  BoxGeometry, Color, EquirectangularReflectionMapping, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Scene, Texture, type TextureLoader,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import { EXTERIOR_PRESETS } from '../lighting/kitchen-lights';
import { STREET_MODEL, StreetView } from './street-view';

// A loader answering each photo with a texture named after it, or failing.
function fakeLoader(fails = false) {
  const loadAsync = vi.fn(async (url: string) => {
    if (fails) throw new Error('not found');
    const texture = new Texture();
    texture.name = url;
    return texture;
  });
  return { loader: { loadAsync } as unknown as TextureLoader, loadAsync };
}

// The street as exported: a baked building and a window lit at night.
function fakeModel() {
  const model = new Group();
  const building = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: new Texture(), color: '#808080' }));
  building.name = 'block';
  const lit = new MeshStandardMaterial({ emissive: '#ffaa55' });
  lit.name = 'lit-warm';
  const window = new Mesh(new BoxGeometry(), lit);
  window.name = 'lights';
  model.add(building, window);
  return model;
}

const settle = () => new Promise(resolve => setTimeout(resolve));
const day = { mode: 'Day' as const, color: '#ffffff', brightness: 1 };

function street(loadModel = vi.fn(async () => fakeModel()), loader = fakeLoader().loader) {
  const scene = new Scene();
  const view = new StreetView(scene, -5.62, loadModel, loader);
  view.load();
  return { scene, loadModel, street: view };
}

function meshes(view: StreetView) {
  const found: Record<string, MeshBasicMaterial> = {};
  view.group.traverse(object => {
    if (object instanceof Mesh) found[object.name] = object.material as MeshBasicMaterial;
  });
  return found;
}

describe('VIS05 street view', () => {
  it('places the street model outside the front wall, upright in the z-up kitchen', async () => {
    const { scene, loadModel, street: view } = street();
    await settle();

    expect(loadModel).toHaveBeenCalledWith(STREET_MODEL);
    expect(view.group.parent).toBe(scene);
    expect(view.group.position.y).toBe(-5.62);
    expect(view.group.children[0].rotation.x).toBeCloseTo(Math.PI / 2);
  });

  it('shows the sky of the weather, upright, each photo loaded once', async () => {
    const { loader, loadAsync } = fakeLoader();
    const { scene, street: view } = street(undefined, loader);

    view.show({ ...day, mode: 'Night' });
    expect((scene.background as Color).getHexString()).toBe(EXTERIOR_PRESETS.Night.sceneBackground.slice(1));
    await settle();
    const night = scene.background as Texture;
    expect(night.name).toBe('/textures/street/sky-night.jpg');
    expect(night.mapping).toBe(EquirectangularReflectionMapping);
    expect(scene.backgroundRotation.x).toBeCloseTo(Math.PI / 2);

    view.show(day);
    view.show({ ...day, mode: 'Night' });
    await settle();
    expect(scene.background).toBe(night);
    expect(loadAsync).toHaveBeenCalledTimes(2);
  });

  it('draws its baked light unlit, tinted and dimmed by the window light, never quite black', async () => {
    const { scene, street: view } = street();
    view.show(day);
    await settle();
    const { block } = meshes(view);
    expect(block).toBeInstanceOf(MeshBasicMaterial);
    expect(block.map).not.toBeNull();
    const full = block.color.r;

    view.show({ ...day, brightness: 0.5 });
    expect(block.color.r).toBeCloseTo(full / 2);
    expect(scene.backgroundIntensity).toBe(0.5);
    view.show({ ...day, color: '#ff0000' });
    expect(block.color.g).toBe(0);
    view.show({ ...day, brightness: 0 });
    expect(block.color.r).toBeGreaterThan(0);
    expect(scene.backgroundIntensity).toBeGreaterThan(0);
  });

  it('lights the windows and street lamps at night only', async () => {
    const { street: view } = street();
    await settle();
    const { lights } = meshes(view);

    view.show({ ...day, mode: 'Night' });
    expect(lights.opacity).toBe(1);
    expect(lights.color.getHexString()).toBe('ffaa55');
    view.show(day);
    expect(lights.opacity).toBe(0);
  });

  it('keeps going without the model or a sky photo', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { scene, street: view } = street(vi.fn(async () => { throw new Error('not found'); }), fakeLoader(true).loader);
    view.show({ ...day, mode: 'Cloudy' });
    await settle();

    expect(scene.background).toBeInstanceOf(Color);
    expect(warn).toHaveBeenCalledWith('Street model unavailable:', expect.any(Error));
    expect(warn).toHaveBeenCalledWith('Street sky Cloudy unavailable:', expect.any(Error));
    warn.mockRestore();
  });

  it('frees the model and the skies when disposed', async () => {
    const { scene, street: view } = street();
    view.show(day);
    await settle();
    const sky = scene.background as Texture;
    const freeSky = vi.spyOn(sky, 'dispose');
    const freeBlock = vi.spyOn(meshes(view)['block'], 'dispose');

    view.dispose();
    await settle();
    expect(view.group.parent).toBeNull();
    expect(freeBlock).toHaveBeenCalled();
    expect(freeSky).toHaveBeenCalled();
  });
});
