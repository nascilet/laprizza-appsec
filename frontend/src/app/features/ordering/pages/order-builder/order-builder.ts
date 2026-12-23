import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { type CatalogueEntry } from '../../../management/catalogue/catalogue.service';
import { startingSize } from '../../../catalogue/catalogue-prices';
import { AllergenNamePipe } from '../../../management/allergens/allergen-name';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import { OrderApi } from '../../order-api.service';
import { OrderDraftStore } from '../../order-draft.store';
import { MAX_QUANTITY_PER_LINE, type PizzaBuilderOptions } from '../../ordering.models';
import { IngredientIcon } from '../../pizza-visual/ingredient-icon';
import { layerOf, type VisualComponent } from '../../../../shared/pizza-visual/ingredient-visuals';
import { PizzaCanvas } from '../../pizza-visual/pizza-canvas';

type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ready'; value: T };

type BuilderComponent = PizzaBuilderOptions['components'][number];
type BuilderType = PizzaBuilderOptions['componentTypes'][number];

let nextStudioId = 0;

export type StudioStep = { kind: 'size' } | { kind: 'type'; type: BuilderType };

// A component type without a maximum (e.g. toppings) accepts any number.
function maxOf(type: BuilderType): number {
  return type.maxComponents ?? Number.POSITIVE_INFINITY;
}

/**
 * WEB08: the client builds the order.
 *
 * The pizza studio composes a pizza from one choice per step (size, then
 * each component type: dough, sauce, cheese, toppings), all shown at once,
 * drawing it as it grows. It opens over the order page, from scratch or with
 * the menu pizza the client chose to
 * customize, complete and in the size of its "from" price: added unchanged
 * it is ordered as the menu pizza; changed, it becomes a personalized pizza
 * that keeps a reference to the menu pizza (domain model 3.11), which itself
 * never changes.
 *
 * The back end prices and validates every line again (BCK12): the prices
 * shown here are estimates until the quote.
 */
@Component({
  selector: 'app-order-builder',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, AllergenNamePipe, LoadingIndicator, PizzaCanvas, IngredientIcon],
  templateUrl: './order-builder.html',
  styleUrl: './order-builder.scss'
})
export class OrderBuilder {
  private readonly api = inject(OrderApi);
  private readonly transloco = inject(TranslocoService);
  readonly draft = inject(OrderDraftStore);

  readonly maxQuantity = MAX_QUANTITY_PER_LINE;
  // Identifies the step sections of this studio in the page.
  readonly uid = `studio-${nextStudioId++}`;

  // The menu pizza to customize, or null to start from scratch.
  readonly pizza = input<CatalogueEntry | null>(null);

  // The name of the pizza added to the order, and the studio closed.
  readonly added = output<string>();
  readonly closed = output<void>();

  readonly options = signal<Load<PizzaBuilderOptions>>({ state: 'loading' });

  // The pizza in the studio.
  readonly customSize = signal<string | null>(null);
  readonly customSelection = signal<Record<string, string[]>>({});
  readonly customQuantity = signal(1);
  // The predefined pizza the studio started from, if any.
  readonly origin = signal<CatalogueEntry | null>(null);
  // Steps the client has decided ('SIZE' or a component type code). Every
  // step needs a decision, also the optional ones ("no sauce"), before the
  // pizza can be added.
  readonly decided = signal<Record<string, boolean>>({});

  constructor() {
    this.loadOptions();

    // The studio opens with the chosen menu pizza, or empty, once the
    // ingredients are loaded.
    effect(() => {
      const pizza = this.pizza();

      if (this.options().state !== 'ready') {
        return;
      }

      untracked(() => pizza ? this.customize(pizza) : this.startFromScratch());
    });
  }

  loadOptions(): void {
    this.options.set({ state: 'loading' });
    this.api.pizzaBuilderOptions().subscribe({
      next: options => {
        this.options.set({ state: 'ready', value: options });
        // Until the client chooses, the smallest size decides which component
        // types are offered (sizes are shown from the smallest).
        this.customSize.set(this.sizesFor(options)[0]?.code ?? null);
      },
      error: () => this.options.set({ state: 'error' })
    });
  }

  // ---- Menu pizzas -------------------------------------------------------

  // Opens a menu pizza in the studio, complete, in the size of its "from"
  // price. Added unchanged it is ordered as the menu pizza; changed, as a
  // personalized one.
  customize(entry: CatalogueEntry): void {
    const options = this.options();

    if (options.state !== 'ready') {
      return;
    }

    const builder = options.value;
    const starting = startingSize(entry)?.code;
    const size = this.sizesFor(builder).some(candidate => candidate.code === starting)
      ? starting!
      : this.customSize();

    const available = new Set(this.componentsIn(builder, size).map(component => component.id));
    const selection: Record<string, string[]> = {};

    for (const component of entry.defaultConfiguration ?? []) {
      const offered = builder.components.find(candidate => candidate.id === component.productId);

      if (offered && available.has(offered.id)) {
        const type = offered.pizzaComponentTypeCode;
        selection[type] = [...(selection[type] ?? []), offered.id];
      }
    }

    this.origin.set(entry);
    this.customSize.set(size);
    this.customSelection.set(selection);
    // The menu pizza arrives complete: every step is already decided.
    this.decided.set(Object.fromEntries([
      ['SIZE', true],
      ...this.typesFor(builder).map(type => [type.code, true])
    ]));
    this.customQuantity.set(1);
  }

  // ---- Studio --------------------------------------------------------------

  componentsIn(options: PizzaBuilderOptions, sizeCode: string | null, typeCode?: string): BuilderComponent[] {
    return options.components.filter(component =>
      component.sizes.some(size => size.code === sizeCode) &&
      (typeCode === undefined || component.pizzaComponentTypeCode === typeCode));
  }

  // Types that have something to offer in the chosen size, or are mandatory.
  typesFor(options: PizzaBuilderOptions): BuilderType[] {
    return options.componentTypes.filter(type =>
      type.minComponents > 0 || this.componentsIn(options, this.customSize(), type.code).length > 0);
  }

  // The size first, then one step per component type in assembly order.
  readonly steps = computed<StudioStep[]>(() => {
    const options = this.options();

    if (options.state !== 'ready') {
      return [];
    }

    return [{ kind: 'size' }, ...this.typesFor(options.value).map(type => ({ kind: 'type' as const, type }))];
  });

  // Steps still to decide, by name, to say what is missing before adding.
  readonly missingSteps = computed(() => this.steps()
    .filter(step => !this.isStepDone(step))
    .map(step => step.kind === 'size' ? this.transloco.translate('ordering.size') : step.type.name));

  // Every step is shown at once; the progress and the summary jump to one.
  scrollTo(index: number): void {
    document.getElementById(`${this.uid}-step-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // A step opens once every mandatory step before it is decided (the size,
  // then the types with a minimum, such as the dough): toppings are never
  // chosen before there is a pizza to put them on. Optional steps (sauce,
  // cheese) do not hold the next ones back.
  isLocked(index: number): boolean {
    return this.lockedBy(index).length > 0;
  }

  // The mandatory steps still to decide before the step at this index.
  lockedBy(index: number): string[] {
    return this.steps()
      .slice(0, index)
      .filter(step => (step.kind === 'size' || step.type.minComponents > 0) && !this.isStepDone(step))
      .map(step => step.kind === 'size' ? this.transloco.translate('ordering.size') : step.type.name);
  }

  private isTypeLocked(type: BuilderType): boolean {
    return this.isLocked(this.steps().findIndex(step => step.kind === 'type' && step.type.code === type.code));
  }

  isStepDone(step: StudioStep): boolean {
    if (step.kind === 'size') {
      return this.isDecided('SIZE') && this.customSize() !== null;
    }

    const count = this.selectedIn(step.type.code).length;
    return this.isDecided(step.type.code) && count >= step.type.minComponents && count <= maxOf(step.type);
  }

  isDecided(key: string): boolean {
    return this.decided()[key] === true;
  }

  // The client chose to leave out an optional component type.
  isNone(type: BuilderType): boolean {
    return this.isDecided(type.code) && this.selectedIn(type.code).length === 0;
  }

  chooseNone(type: BuilderType): void {
    if (type.minComponents > 0 || this.isTypeLocked(type)) {
      return;
    }

    this.customSelection.update(selection => ({ ...selection, [type.code]: [] }));
    this.decided.update(decided => ({ ...decided, [type.code]: true }));
  }

  // Sizes with something to offer, from the smallest: sizes have no order of
  // their own, so they are ordered by the price of their cheapest dough (or,
  // without doughs, of their cheapest component).
  sizesFor(options: PizzaBuilderOptions): PizzaBuilderOptions['pizzaSizes'] {
    const cheapest = (code: string) => {
      const offered = this.componentsIn(options, code);
      const doughs = offered.filter(component => layerOf(component.pizzaComponentTypeCode) === 'dough');

      return Math.min(...(doughs.length ? doughs : offered)
        .map(component => component.sizes.find(size => size.code === code)!.price));
    };

    return options.pizzaSizes
      .filter(size => this.componentsIn(options, size.code).length > 0)
      .map(size => ({ size, price: cheapest(size.code) }))
      .sort((a, b) => a.price - b.price)
      .map(({ size }) => size);
  }

  priceIn(component: BuilderComponent): number | null {
    return component.sizes.find(size => size.code === this.customSize())?.price ?? null;
  }

  chosenNamesOf(typeCode: string): string[] {
    return this.customComponents()
      .filter(component => component.pizzaComponentTypeCode === typeCode)
      .map(component => component.name);
  }

  selectedIn(typeCode: string): string[] {
    return this.customSelection()[typeCode] ?? [];
  }

  isSelected(typeCode: string, componentId: string): boolean {
    return this.selectedIn(typeCode).includes(componentId);
  }

  // Further choices are blocked once a type has its maximum.
  isBlocked(type: BuilderType, componentId: string): boolean {
    return maxOf(type) > 1
      && !this.isSelected(type.code, componentId)
      && this.selectedIn(type.code).length >= maxOf(type);
  }

  ruleOf(type: BuilderType): { key: string; params: Record<string, number> } {
    if (type.maxComponents === null || type.maxComponents === undefined) {
      return type.minComponents > 0
        ? { key: 'ordering.builder.chooseAtLeast', params: { count: type.minComponents } }
        : { key: 'ordering.builder.chooseAny', params: {} };
    }

    if (type.minComponents === 0 && type.maxComponents === 1) {
      return { key: 'ordering.builder.chooseOneOrNone', params: {} };
    }

    return type.minComponents === type.maxComponents
      ? { key: 'ordering.builder.chooseExactly', params: { count: type.minComponents } }
      : { key: 'ordering.builder.chooseBetween', params: { min: type.minComponents, max: type.maxComponents } };
  }

  chooseCustomSize(code: string): void {
    const options = this.options();
    this.customSize.set(code);

    if (options.state !== 'ready') {
      return;
    }

    // Components not offered in the new size are dropped, and a choice that
    // loses all its components has to be made again.
    const available = new Set(this.componentsIn(options.value, code).map(component => component.id));
    const before = this.customSelection();
    const after = Object.fromEntries(
      Object.entries(before).map(([type, ids]) => [type, ids.filter(id => available.has(id))])
    );
    const lost = Object.keys(after).filter(type => before[type].length > 0 && after[type].length === 0);

    this.customSelection.set(after);
    this.decided.update(decided => ({
      ...decided,
      SIZE: true,
      ...Object.fromEntries(lost.map(type => [type, false]))
    }));
  }

  toggle(type: BuilderType, componentId: string): void {
    if (this.isTypeLocked(type)) {
      return;
    }

    this.customSelection.update(selection => {
      const current = selection[type.code] ?? [];

      if (maxOf(type) === 1) {
        return { ...selection, [type.code]: current.includes(componentId) && type.minComponents === 0 ? [] : [componentId] };
      }

      const next = current.includes(componentId)
        ? current.filter(id => id !== componentId)
        : current.length < maxOf(type) ? [...current, componentId] : current;

      return { ...selection, [type.code]: next };
    });

    // Choosing decides the step; removing the last choice reopens it.
    const chosen = this.selectedIn(type.code).length > 0;
    this.decided.update(decided => ({ ...decided, [type.code]: chosen }));
  }

  chooseCustomQuantity(value: string): void {
    this.customQuantity.set(this.toQuantity(value));
  }

  changeCustomQuantity(delta: number): void {
    this.customQuantity.update(quantity => Math.min(this.maxQuantity, Math.max(1, quantity + delta)));
  }

  // An empty board: the client starts by choosing the size.
  startFromScratch(): void {
    this.origin.set(null);
    this.customSelection.set({});
    this.decided.set({});
    this.customQuantity.set(1);
  }

  // Types whose number of choices is outside their limits.
  readonly customProblems = computed(() => {
    const options = this.options();

    if (options.state !== 'ready') {
      return [];
    }

    return this.typesFor(options.value).filter(type => {
      const count = this.selectedIn(type.code).length;
      return count < type.minComponents || count > maxOf(type);
    });
  });

  // Selected components in assembly order.
  readonly customComponents = computed(() => {
    const options = this.options();

    if (options.state !== 'ready') {
      return [];
    }

    const order = new Map(options.value.componentTypes.map(type => [type.code, type.assemblyOrder]));
    const ids = new Set(Object.values(this.customSelection()).flat());

    return options.value.components
      .filter(component => ids.has(component.id))
      .sort((a, b) => (order.get(a.pizzaComponentTypeCode) ?? 99) - (order.get(b.pizzaComponentTypeCode) ?? 99));
  });

  // What the pizza canvas draws, in the order the components were chosen
  // within each type, so new toppings are added on top.
  readonly canvasComponents = computed<VisualComponent[]>(() => {
    const byId = new Map(this.customComponents().map(component => [component.id, component]));
    const hasDoughStep = this.steps().some(step => step.kind === 'type' && layerOf(step.type.code) === 'dough');
    const hasDough = this.customComponents().some(component => layerOf(component.pizzaComponentTypeCode) === 'dough');

    // Nothing lies on the bare board: sauce and toppings need a dough (for
    // instance after a size change that drops the chosen dough).
    if (hasDoughStep && !hasDough) {
      return [];
    }

    return this.customComponents()
      .map(component => component.pizzaComponentTypeCode)
      .filter((type, index, all) => all.indexOf(type) === index)
      .flatMap(type => this.selectedIn(type).map(id => byId.get(id)!).filter(Boolean))
      .map(component => ({ id: component.id, name: component.name, typeCode: component.pizzaComponentTypeCode }));
  });

  readonly customAllergens = computed(() => {
    const seen = new Map<string, BuilderComponent['allergens'][number]>();

    for (const component of this.customComponents()) {
      component.allergens.forEach(allergen => seen.set(allergen.code, allergen));
    }

    return [...seen.values()];
  });

  // The studio still holds the predefined pizza exactly as on the menu.
  readonly isUnchanged = computed(() => {
    const origin = this.origin();
    const size = this.customSize();

    if (!origin || !size || !(origin.availableSizes ?? []).some(candidate => candidate.code === size)) {
      return false;
    }

    const chosen = new Set(this.customComponents().map(component => component.id));
    const defaults = new Set((origin.defaultConfiguration ?? []).map(component => component.productId));

    return chosen.size === defaults.size && [...defaults].every(id => chosen.has(id));
  });

  readonly customPrice = computed(() => {
    const origin = this.origin();

    if (origin && this.isUnchanged()) {
      return origin.availableSizes!.find(size => size.code === this.customSize())!.price;
    }

    return this.customComponents().reduce((total, component) =>
      total + Math.round((this.priceIn(component) ?? 0) * 100), 0) / 100;
  });

  readonly customName = computed(() => {
    const origin = this.origin();

    if (!origin) {
      return this.transloco.translate('ordering.personalizedPizza');
    }

    return this.isUnchanged()
      ? origin.name
      : this.transloco.translate('ordering.builder.customizedName', { name: origin.name });
  });

  readonly customSizeName = computed(() => {
    const options = this.options();
    return options.state === 'ready'
      ? options.value.pizzaSizes.find(size => size.code === this.customSize())?.name ?? ''
      : '';
  });

  readonly canvasLabel = computed(() => {
    const names = this.customComponents().map(component => component.name).join(', ');
    return names ? `${this.customName()}: ${names}` : this.customName();
  });

  readonly customReady = computed(() =>
    this.customSize() !== null
    && this.customComponents().length > 0
    && this.customProblems().length === 0
    && this.steps().every(step => this.isStepDone(step)));

  addCustom(): void {
    const options = this.options();
    const origin = this.origin();

    if (!this.customReady() || options.state !== 'ready') {
      return;
    }

    if (origin && this.isUnchanged()) {
      this.addPredefinedIn(origin, this.customSize()!, this.customQuantity());
      this.added.emit(origin.name);
      this.startFromScratch();
      return;
    }

    const name = this.customName();
    const size = options.value.pizzaSizes.find(candidate => candidate.code === this.customSize())!;
    const components = this.customComponents();

    this.draft.add(
      {
        kind: 'PERSONALIZED',
        ...(origin ? { sourceProductId: origin.id } : {}),
        components: components.map(component => component.id),
        pizzaSizeCode: size.code
      },
      this.customQuantity(),
      {
        name,
        sizeName: size.name,
        components: components.map(component => component.name),
        estimatedUnitPrice: this.customPrice()
      }
    );
    this.added.emit(name);
    this.startFromScratch();
  }

  private addPredefinedIn(entry: CatalogueEntry, sizeCode: string, quantity: number): void {
    const size = entry.availableSizes!.find(candidate => candidate.code === sizeCode)!;

    this.draft.add(
      { kind: 'PREDEFINED', productId: entry.id, pizzaSizeCode: size.code },
      quantity,
      {
        name: entry.name,
        sizeName: size.name,
        components: (entry.defaultConfiguration ?? []).map(component => component.name ?? '').filter(Boolean),
        estimatedUnitPrice: size.price
      }
    );
  }

  private toQuantity(value: string): number {
    const quantity = Math.trunc(Number(value));
    return Number.isFinite(quantity) ? Math.min(this.maxQuantity, Math.max(1, quantity)) : 1;
  }
}
