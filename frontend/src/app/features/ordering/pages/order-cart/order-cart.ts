import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { catchError, debounceTime, map, of, switchMap } from 'rxjs';

import { AllergenNamePipe } from '../../../management/allergens/allergen-name';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import { deliveryMarkerValidator, isValidDeliveryMarker } from '../../delivery-marker';
import { ActiveOrderStore } from '../../active-order.store';
import { saveGuestOrderToken } from '../../guest-order-access';
import { OrderApi } from '../../order-api.service';
import { OrderDraftStore } from '../../order-draft.store';
import { describeOrderError } from '../../order-errors';
import { MAX_QUANTITY_PER_LINE, type FulfilmentType, type PizzaBuilderOptions, type Quote } from '../../ordering.models';

type QuoteState =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'ready'; quote: Quote }
  | { state: 'error'; messageKey: string };

/**
 * WEB08: the client reviews the draft, chooses table delivery (with the
 * delivery marker) or not, sees the back-end quote and submits. The
 * submission confirms the order: there is no staff confirmation. A rejected
 * submission keeps the draft and explains the problem; retrying the same
 * draft never creates a second order (idempotency key).
 */
@Component({
  selector: 'app-order-cart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ReactiveFormsModule, TranslocoPipe, AllergenNamePipe, LoadingIndicator],
  templateUrl: './order-cart.html',
  styleUrl: './order-cart.scss'
})
export class OrderCart {
  private readonly api = inject(OrderApi);
  private readonly router = inject(Router);
  private readonly activeOrder = inject(ActiveOrderStore);
  readonly draft = inject(OrderDraftStore);

  readonly maxQuantity = MAX_QUANTITY_PER_LINE;

  readonly marker = new FormControl<string>(this.draft.fulfilment().markerCode ?? '', {
    nonNullable: true,
    validators: [deliveryMarkerValidator]
  });

  readonly fulfilmentType = computed(() => this.draft.fulfilment().type);

  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly markerError = signal<string | null>(null);

  // Allergen names (with their EU codes) to show the quote's allergen codes.
  private readonly allergenDirectory = signal(new Map<string, { code: string; name: string; euCode?: string | null }>());

  // The price does not depend on how the order is delivered, so the quote is
  // requested as soon as the lines change, even before the marker is valid.
  readonly quote = signal<QuoteState>({ state: 'idle' });

  constructor() {
    const destroyRef = inject(DestroyRef);

    this.marker.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe(value => {
      this.markerError.set(null);
      this.draft.setFulfilment({ type: 'TABLE', markerCode: value });
    });

    toObservable(this.draft.lines).pipe(
      debounceTime(300),
      switchMap(lines => {
        if (lines.length === 0) {
          return of<QuoteState>({ state: 'idle' });
        }

        this.quote.set({ state: 'loading' });

        return this.api.quote({
          items: this.draft.toRequest().items,
          fulfilment: { type: 'NON_TABLE', markerCode: null }
        }).pipe(
          map(quote => ({ state: 'ready', quote }) as QuoteState),
          catchError(error => of<QuoteState>({ state: 'error', messageKey: describeOrderError(error).messageKey }))
        );
      }),
      takeUntilDestroyed(destroyRef)
    ).subscribe(state => this.quote.set(state));

    this.api.pizzaBuilderOptions().pipe(takeUntilDestroyed(destroyRef)).subscribe({
      next: (options: PizzaBuilderOptions) => this.allergenDirectory.set(new Map(
        options.components.flatMap(component => component.allergens).map(allergen => [allergen.code, allergen])
      )),
      error: () => undefined
    });
  }

  allergen(code: string): { name: string; euCode?: string | null } {
    return this.allergenDirectory().get(code) ?? { name: code };
  }

  chooseFulfilment(type: FulfilmentType): void {
    this.submitError.set(null);
    this.markerError.set(null);
    this.draft.setFulfilment(type === 'TABLE'
      ? { type: 'TABLE', markerCode: this.marker.value }
      : { type: 'NON_TABLE', markerCode: null });
  }

  changeQuantity(lineId: string, value: string): void {
    this.draft.setQuantity(lineId, Number(value));
  }

  remove(lineId: string): void {
    this.draft.remove(lineId);
  }

  readonly canSubmit = computed(() =>
    !this.draft.isEmpty() && !this.submitting() &&
    (this.fulfilmentType() === 'NON_TABLE' || isValidDeliveryMarker(this.draft.fulfilment().markerCode)));

  submit(): void {
    if (this.fulfilmentType() === 'TABLE' && this.marker.invalid) {
      this.marker.markAsTouched();
      return;
    }

    if (!this.canSubmit()) {
      return;
    }

    this.submitting.set(true);
    this.submitError.set(null);
    this.markerError.set(null);

    this.api.submit(this.draft.toRequest(), this.draft.idempotencyKey()).subscribe({
      next: order => {
        if (order.accessToken) {
          saveGuestOrderToken(order.id, order.accessToken);
        }

        // Followed from the header until it is received.
        this.activeOrder.track(order);
        this.draft.clear();
        this.submitting.set(false);
        void this.router.navigate(['/orders', order.id], { state: { order } });
      },
      error: error => {
        const { messageKey, markerField } = describeOrderError(error);

        // The draft is kept as it is, so the client only corrects the problem.
        if (markerField) {
          this.markerError.set(messageKey);
        } else {
          this.submitError.set(messageKey);
        }

        this.submitting.set(false);
      }
    });
  }
}
