import { Injectable, signal } from '@angular/core';

export type FeedbackKind = 'success' | 'error' | 'info';

export interface FeedbackMessage {
  id: number;
  kind: FeedbackKind;
  // Translation key shown to the user.
  messageKey: string;
  params?: Record<string, unknown>;
}

const SUCCESS_DURATION_MS = 5000;

// WEB04: shared success, error and information messages.
// Success messages close automatically; errors stay until the user closes them.
@Injectable({
  providedIn: 'root'
})
export class FeedbackService {
  private readonly current = signal<FeedbackMessage[]>([]);
  private nextId = 1;

  readonly messages = this.current.asReadonly();

  success(messageKey: string, params?: Record<string, unknown>): void {
    const id = this.add('success', messageKey, params);

    setTimeout(() => this.dismiss(id), SUCCESS_DURATION_MS);
  }

  error(messageKey: string, params?: Record<string, unknown>): void {
    this.add('error', messageKey, params);
  }

  info(messageKey: string, params?: Record<string, unknown>): void {
    this.add('info', messageKey, params);
  }

  dismiss(id: number): void {
    this.current.update(messages =>
      messages.filter(message => message.id !== id)
    );
  }

  clear(): void {
    this.current.set([]);
  }

  private add(
    kind: FeedbackKind,
    messageKey: string,
    params?: Record<string, unknown>
  ): number {
    const id = this.nextId++;

    this.current.update(messages => [
      ...messages,
      { id, kind, messageKey, params }
    ]);

    return id;
  }
}
