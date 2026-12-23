import { TestBed } from '@angular/core/testing';

import { ConfirmService } from './confirm.service';

const options = {
  titleKey: 'title',
  messageKey: 'message',
  confirmKey: 'confirm'
};

describe('ConfirmService', () => {
  let service: ConfirmService;

  beforeEach(() => {
    service = TestBed.inject(ConfirmService);
  });

  it('should resolve with the user answer and close the request', async () => {
    const answer = service.confirm(options);

    expect(service.request()?.titleKey).toBe('title');

    service.answer(true);

    await expect(answer).resolves.toBe(true);
    expect(service.request()).toBeNull();
  });

  it('should cancel a pending confirmation when a new one starts', async () => {
    const first = service.confirm(options);
    const second = service.confirm({ ...options, titleKey: 'second' });

    await expect(first).resolves.toBe(false);
    expect(service.request()?.titleKey).toBe('second');

    service.answer(false);

    await expect(second).resolves.toBe(false);
  });
});
