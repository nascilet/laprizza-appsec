import { afterEach, describe, expect, it, vi } from 'vitest';

import { whenAudioAllowed } from './audio-unlock';

function pageHadGesture(active: boolean): void {
  vi.stubGlobal('navigator', { userActivation: { hasBeenActive: active } });
}

describe('whenAudioAllowed', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('starts at once when the page already had a gesture', () => {
    pageHadGesture(true);
    const start = vi.fn();

    whenAudioAllowed(start, new EventTarget());

    expect(start).toHaveBeenCalledTimes(1);
  });

  it('otherwise waits for the first click or key press, once', () => {
    pageHadGesture(false);
    const target = new EventTarget();
    const start = vi.fn();

    whenAudioAllowed(start, target);
    expect(start).not.toHaveBeenCalled();

    target.dispatchEvent(new Event('keydown'));
    target.dispatchEvent(new Event('pointerdown'));

    expect(start).toHaveBeenCalledTimes(1);
  });

  it('stops waiting when cancelled', () => {
    pageHadGesture(false);
    const target = new EventTarget();
    const start = vi.fn();

    whenAudioAllowed(start, target)();
    target.dispatchEvent(new Event('pointerdown'));

    expect(start).not.toHaveBeenCalled();
  });
});
