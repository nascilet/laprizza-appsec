import { describe, expect, it, vi } from 'vitest';

import { revealAndFocus } from './reveal-and-focus';

describe('revealAndFocus', () => {
  it('should scroll the field into view and focus it without scrolling again', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.scrollIntoView = vi.fn();

    revealAndFocus(input);

    expect(input.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(document.activeElement).toBe(input);

    input.remove();
  });

  it('should do nothing when the field is not rendered', () => {
    expect(() => revealAndFocus(undefined)).not.toThrow();
  });
});
