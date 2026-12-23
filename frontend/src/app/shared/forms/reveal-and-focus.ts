// Brings a form field into view and moves the keyboard focus to it, e.g. the
// call to action of an empty list or the start of an edit (WEB02: forms
// usable with a keyboard). Scrolling happens first so focus does not jump.
export function revealAndFocus(element: HTMLElement | null | undefined): void {
  element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  element?.focus({ preventScroll: true });
}
