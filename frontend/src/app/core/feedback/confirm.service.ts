import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  titleKey: string;
  messageKey: string;
  confirmKey: string;
  params?: Record<string, unknown>;
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

// WEB04: asks for confirmation before actions with significant consequences.
@Injectable({
  providedIn: 'root'
})
export class ConfirmService {
  private readonly current = signal<ConfirmRequest | null>(null);

  readonly request = this.current.asReadonly();

  confirm(options: ConfirmOptions): Promise<boolean> {
    // Only one confirmation at a time: a pending one counts as cancelled.
    this.current()?.resolve(false);

    return new Promise(resolve => {
      this.current.set({ ...options, resolve });
    });
  }

  answer(confirmed: boolean): void {
    const request = this.current();

    if (!request) {
      return;
    }

    this.current.set(null);
    request.resolve(confirmed);
  }
}
