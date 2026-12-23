// VIS13: browsers only let a page play audio after the user has interacted
// with it. Calls `start` at once when the page already had a gesture (the
// usual case: the viewer is opened from the menu), otherwise at the first
// click or key press. Returns a function that stops waiting.

const GESTURES = ['pointerdown', 'keydown'] as const;

export function whenAudioAllowed(start: () => void, target: EventTarget = window): () => void {
  if (navigator.userActivation?.hasBeenActive) {
    start();
    return () => undefined;
  }
  const cancel = () => GESTURES.forEach(event => target.removeEventListener(event, onGesture, true));
  const onGesture = () => {
    cancel();
    start();
  };
  GESTURES.forEach(event => target.addEventListener(event, onGesture, true));
  return cancel;
}
