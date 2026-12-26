import { Injectable, computed, signal } from '@angular/core';

import {
  MAX_PIZZAS_PER_ORDER,
  MAX_QUANTITY_PER_LINE,
  type Fulfilment,
  type OrderItemRequest,
  type OrderRequest
} from './ordering.models';

// What is shown for a line before the back end prices it.
export interface DraftLineLabel {
  name: string;
  sizeName: string;
  components: string[];
  // Sum of the component prices known to the SPA; the quote is authoritative.
  estimatedUnitPrice: number | null;
}

export interface DraftLine {
  id: string;
  item: Omit<OrderItemRequest, 'quantity'>;
  quantity: number;
  label: DraftLineLabel;
}

interface StoredDraft {
  lines: DraftLine[];
  fulfilment: Fulfilment;
  idempotencyKey: string;
}

const STORAGE_KEY = 'laprizza.orderDraft';

// randomUUID needs a secure context (HTTPS); getRandomValues works everywhere
function newKey(): string {
  if (globalThis.crypto.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return `draft-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

function clamp(quantity: number): number {
  return Math.min(MAX_QUANTITY_PER_LINE, Math.max(1, Math.trunc(quantity) || 1));
}

/**
 * WEB08: the client's order draft. It lives in the browser session, so it
 * survives a page reload and a rejected submission, and holds no personal
 * data. The idempotency key identifies one version of the draft: retrying
 * the same draft sends the same key (the order is never created twice), and
 * any change to the draft starts a new key.
 */
@Injectable({ providedIn: 'root' })
export class OrderDraftStore {
  private readonly state = signal<StoredDraft>(this.load());

  readonly lines = computed(() => this.state().lines);
  readonly fulfilment = computed(() => this.state().fulfilment);
  readonly idempotencyKey = computed(() => this.state().idempotencyKey);
  readonly pizzaCount = computed(() => this.state().lines.reduce((total, line) => total + line.quantity, 0));
  readonly isEmpty = computed(() => this.state().lines.length === 0);
  // Estimated total, shown next to the cart; the quote is authoritative.
  readonly estimatedTotal = computed(() => this.state().lines.reduce(
    (total, line) => total + Math.round((line.label.estimatedUnitPrice ?? 0) * 100) * line.quantity, 0) / 100);
  readonly canAddPizzas = computed(() => this.pizzaCount() < MAX_PIZZAS_PER_ORDER);

  add(item: Omit<OrderItemRequest, 'quantity'>, quantity: number, label: DraftLineLabel): void {
    const room = MAX_PIZZAS_PER_ORDER - this.pizzaCount();

    if (room <= 0) {
      return;
    }

    this.update(draft => ({
      ...draft,
      lines: [...draft.lines, { id: newKey(), item, quantity: Math.min(clamp(quantity), room), label }]
    }));
  }

  setQuantity(lineId: string, quantity: number): void {
    this.update(draft => {
      const others = draft.lines.filter(line => line.id !== lineId).reduce((total, line) => total + line.quantity, 0);
      const allowed = Math.min(clamp(quantity), MAX_PIZZAS_PER_ORDER - others);

      return {
        ...draft,
        lines: draft.lines.map(line => (line.id === lineId ? { ...line, quantity: Math.max(1, allowed) } : line))
      };
    });
  }

  remove(lineId: string): void {
    this.update(draft => ({ ...draft, lines: draft.lines.filter(line => line.id !== lineId) }));
  }

  setFulfilment(fulfilment: Fulfilment): void {
    const current = this.state().fulfilment;

    if (current.type === fulfilment.type && current.markerCode === fulfilment.markerCode) {
      return;
    }

    this.update(draft => ({ ...draft, fulfilment }));
  }

  // After a successful submission the draft is finished.
  clear(): void {
    this.state.set(this.empty());
    this.save();
  }

  toRequest(): OrderRequest {
    const { lines, fulfilment } = this.state();

    return {
      items: lines.map(line => ({ ...line.item, quantity: line.quantity })),
      fulfilment: fulfilment.type === 'TABLE'
        ? { type: 'TABLE', markerCode: (fulfilment.markerCode ?? '').trim() }
        : { type: 'NON_TABLE', markerCode: null }
    };
  }

  private update(change: (draft: StoredDraft) => StoredDraft): void {
    this.state.set({ ...change(this.state()), idempotencyKey: newKey() });
    this.save();
  }

  private empty(): StoredDraft {
    return { lines: [], fulfilment: { type: 'TABLE', markerCode: '' }, idempotencyKey: newKey() };
  }

  private load(): StoredDraft {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as StoredDraft) : null;

      if (parsed && Array.isArray(parsed.lines) && parsed.fulfilment && typeof parsed.idempotencyKey === 'string') {
        return parsed;
      }
    } catch {
      // Unavailable or corrupted storage: start a new draft.
    }

    return this.empty();
  }

  private save(): void {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.state()));
    } catch {
      // The draft still works for this page; it is just not kept on reload.
    }
  }
}
