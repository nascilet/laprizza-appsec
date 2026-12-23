import { TestBed } from '@angular/core/testing';

import { FeedbackService } from './feedback.service';

// WEB01 / WEB04: one shared service reports results on every page.
describe('FeedbackService', () => {
  let feedback: FeedbackService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({});
    feedback = TestBed.inject(FeedbackService);
  });

  afterEach(() => vi.useRealTimers());

  it('shows a success message and closes it automatically', () => {
    feedback.success('saved', { name: 'Margherita' });

    expect(feedback.messages()).toEqual([
      expect.objectContaining({ kind: 'success', messageKey: 'saved', params: { name: 'Margherita' } }),
    ]);

    vi.advanceTimersByTime(5000);
    expect(feedback.messages()).toEqual([]);
  });

  it('keeps an error until the user closes it', () => {
    feedback.error('failed');
    vi.advanceTimersByTime(60_000);

    const [message] = feedback.messages();
    expect(message.kind).toBe('error');

    feedback.dismiss(message.id);
    expect(feedback.messages()).toEqual([]);
  });

  it('shows several messages with different identifiers', () => {
    feedback.info('a');
    feedback.error('b');

    const ids = feedback.messages().map(m => m.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('closing one message keeps the others', () => {
    feedback.error('a');
    feedback.error('b');

    feedback.dismiss(feedback.messages()[0].id);

    expect(feedback.messages().map(m => m.messageKey)).toEqual(['b']);
  });

  it('clear removes every message', () => {
    feedback.error('a');
    feedback.info('b');

    feedback.clear();

    expect(feedback.messages()).toEqual([]);
  });
});
