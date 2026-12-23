import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AllergenNamePipe, allergenName } from '../../allergens/allergen-name';
import { catchError, forkJoin, map, merge, Observable, of, switchMap } from 'rxjs';

import { describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { integer, notBlank } from '../../../../shared/forms/validators';
import { FieldError } from '../../../../shared/ui/field-error/field-error';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import {
  Product,
  MEASUREMENT_UNITS,
  MeasurementUnit,
  PRODUCT_IMAGE_MAX_SIZE,
  PRODUCT_IMAGE_TYPES,
  PRODUCT_LOOKUP_LIMIT,
  PRODUCT_PAGE_SIZE,
  ProductChanges,
  ProductFilters,
  ProductionMode,
  ProductService
} from '../product.service';
import { Allergen, AllergenService } from '../../allergens/allergen.service';
import { allergenIcon } from '../../allergens/allergen-icon';
import {
  PizzaComponentType,
  PizzaComponentTypeService
} from '../../pizza-component-types/pizza-component-type.service';
import { CategoryService, ProductCategory } from '../../categories/category.service';
import { PizzaSize, PizzaSizeService } from '../../pizza-sizes/pizza-size.service';
import { PredefinedPizzaService } from '../../predefined-pizzas/predefined-pizza.service';

type ProductKind = '' | 'sellable' | 'component' | 'stock' | 'pizza';

const PRODUCT_KINDS: readonly ProductKind[] = ['sellable', 'component', 'stock', 'pizza'];

interface ErrorMessage {
  key: string;
  params?: Record<string, unknown>;
}

interface ComponentGroup {
  type: PizzaComponentType;
  components: Product[];
}

// A product must be sold directly, used as a pizza component, or both.
// Reads the raw value: the pizza component option is disabled (so left out of
// `value`) when the product has size configurations and must stay a component.
function sellableOrComponent(group: AbstractControl): ValidationErrors | null {
  const { isSellable, isPizzaComponent } = (group as FormGroup).getRawValue();

  return isSellable || isPizzaComponent ? null : { purpose: true };
}

function isPredefinedPizza(product: Product): boolean {
  return product.defaultPizzaConfiguration !== null;
}

// WEB05: management page for the products of BCK05 and the predefined
// pizzas of BCK10. A predefined pizza is a product too (domain 3.10): when a
// category marked for pizzas is chosen, the form asks for its components
// instead of a price, stock or recipe, which a pizza cannot have.
@Component({
  selector: 'app-products-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TranslocoPipe, FieldError, LoadingIndicator, Icon, AllergenNamePipe],
  templateUrl: './products-page.html'
})
export class ProductsPage implements OnInit {
  readonly allergenIcon = allergenIcon;
  readonly measurementUnits = MEASUREMENT_UNITS;

  private readonly productService = inject(ProductService);
  private readonly pizzaService = inject(PredefinedPizzaService);
  private readonly allergenService = inject(AllergenService);
  private readonly componentTypeService = inject(PizzaComponentTypeService);
  private readonly categoryService = inject(CategoryService);
  private readonly pizzaSizeService = inject(PizzaSizeService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly transloco = inject(TranslocoService);

  // Emits when the language changes or its translations finish loading.
  private readonly translation = toSignal(this.transloco.selectTranslation());
  private readonly destroyRef = inject(DestroyRef);

  readonly pageSize = PRODUCT_PAGE_SIZE;

  readonly products = signal<Product[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');
  readonly filtered = signal(false);
  readonly skip = signal(0);
  readonly hasNextPage = signal(false);

  readonly categories = signal<ProductCategory[]>([]);
  readonly allergens = signal<Allergen[]>([]);
  readonly componentTypes = signal<PizzaComponentType[]>([]);
  readonly pizzaSizes = signal<PizzaSize[]>([]);
  // Every product except the predefined pizzas, also inactive ones: recipe
  // ingredients, pizza components, and their names and allergens.
  readonly ingredients = signal<Product[]>([]);
  readonly referenceErrorKey = signal('');

  // Recipe of an internally produced product (domain 3.21), edited row by row.
  readonly recipeItems = signal<{ productId: string; quantity: number | null }[]>([]);
  readonly recipeErrorKey = signal('');

  // Predefined pizza mode: decided by the category when creating and by the
  // product itself when editing (a product never turns into a pizza).
  readonly pizzaMode = signal(false);
  readonly pizzaComponents = signal<string[]>([]);
  readonly componentsError = signal<ErrorMessage | null>(null);

  // Picture shown in the catalogue: a newly chosen file, or the removal of
  // the current one, is sent after the product itself is saved.
  readonly imageFile = signal<File | null>(null);
  readonly imagePreview = signal<string | null>(null);
  readonly imageRemoved = signal(false);
  readonly imageErrorKey = signal('');
  // Only sellable products (pizzas included) have a picture in the catalogue.
  private readonly sellable = signal(true);
  readonly imageAllowed = computed(() => this.pizzaMode() || this.sellable());

  // Stock consumed in each configured pizza size, asked for when stock
  // control starts for a component (domain rule 4.3), keyed by size id.
  readonly sizeStockUnits = signal<Record<string, number | null>>({});
  readonly sizeStockErrorKey = signal('');

  readonly editing = signal<Product | null>(null);
  readonly saving = signal(false);
  readonly saveErrorKey = signal('');

  readonly togglingId = signal<string | null>(null);

  private readonly nameInput =
    viewChild<ElementRef<HTMLInputElement>>('nameInput');

  private readonly formDialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('formDialog');

  // The form is open (over the list), for a new product or `editing()`.
  readonly formOpen = signal(false);

  private readonly categoryNames = computed(
    () => new Map(this.categories().map(category => [category.code, category.name]))
  );

  // Names in the current language (EU allergens are translated from their code).
  private readonly allergenNames = computed(() => {
    this.translation();

    return new Map(this.allergens().map(allergen => [
      allergen.code,
      allergenName(allergen, key => this.transloco.translate(key))
    ]));
  });

  private readonly componentTypeNames = computed(
    () => new Map(this.componentTypes().map(type => [type.code, type.name]))
  );

  private readonly productsById = computed(
    () => new Map(this.ingredients().map(product => [product.id, product]))
  );

  private readonly pizzaCategoryCodes = computed(
    () => new Set(
      this.categories()
        .filter(category => category.forPredefinedPizzas)
        .map(category => category.code)
    )
  );

  // A pizza stays in a pizza category (domain rule 4.5) and an existing
  // product is not offered the pizza categories, since it cannot become one.
  readonly formCategories = computed(() => {
    const editing = this.editing();

    if (!editing) {
      return this.categories();
    }

    const pizza = isPredefinedPizza(editing);

    return this.categories().filter(category =>
      category.code === editing.categoryCode ||
      this.pizzaCategoryCodes().has(category.code) === pizza
    );
  });

  // Active components grouped by type, in assembly order, for the pizza form.
  readonly componentGroups = computed<ComponentGroup[]>(() =>
    this.componentTypes()
      .map(type => ({
        type,
        components: this.ingredients().filter(
          product => product.active && product.pizzaComponentTypeCode === type.code
        )
      }))
      .filter(group => group.components.length > 0)
  );

  readonly filterForm = this.fb.nonNullable.group({
    name: [''],
    categoryCode: [''],
    allergenCode: [''],
    kind: ['' as ProductKind],
    active: ['']
  });

  readonly form = this.fb.group(
    {
      name: this.fb.nonNullable.control('', [Validators.required, notBlank]),
      description: this.fb.nonNullable.control('', [Validators.required, notBlank]),
      categoryCode: this.fb.nonNullable.control('', Validators.required),
      allergenCodes: this.fb.nonNullable.control<string[]>([]),
      isSellable: this.fb.nonNullable.control(true),
      price: this.fb.control<number | null>(null),
      isPizzaComponent: this.fb.nonNullable.control(false),
      pizzaComponentTypeCode: this.fb.nonNullable.control(''),
      stockControlled: this.fb.nonNullable.control(false),
      stockUnits: this.fb.control<number | null>(null),
      // Stock units consumed per unit sold (sellable and stock-controlled).
      stockUnitsPerSale: this.fb.control<number | null>(null),
      productionMode: this.fb.nonNullable.control<ProductionMode | ''>(''),
      // Every product that is not a pizza counts its stock in a measure.
      measurementUnit: this.fb.nonNullable.control<MeasurementUnit>('UNIT', Validators.required)
    },
    {
      // A pizza is always sellable, so the purpose check does not apply to it.
      validators: (group: AbstractControl) => (this.pizzaMode() ? null : sellableOrComponent(group))
    }
  );

  constructor() {
    const controls = this.form.controls;

    controls.isSellable.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(isSellable => this.sellable.set(isSellable));

    // The price, component type and initial stock are only required
    // when the related option is chosen.
    merge(
      controls.isSellable.valueChanges,
      controls.isPizzaComponent.valueChanges,
      controls.stockControlled.valueChanges
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.updateConditionalValidators());

    merge(
      controls.isPizzaComponent.valueChanges,
      controls.productionMode.valueChanges
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const { isPizzaComponent, productionMode } = this.form.getRawValue();

        this.internalComponent.set(isPizzaComponent && productionMode === 'INTERNAL');
      });

    // Choosing a pizza category turns a new product into a predefined pizza.
    controls.categoryCode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(categoryCode => {
        if (!this.editing()) {
          this.setPizzaMode(this.pizzaCategoryCodes().has(categoryCode));
        }
      });

    this.updateConditionalValidators();
  }

  ngOnInit(): void {
    // The old pizza page links here with ?kind=pizza.
    const kind = this.route.snapshot.queryParamMap.get('kind') as ProductKind | null;

    if (kind && PRODUCT_KINDS.includes(kind)) {
      this.filterForm.controls.kind.setValue(kind);
    }

    this.loadReferenceData();
    this.load();
  }

  loadReferenceData(): void {
    this.referenceErrorKey.set('');

    forkJoin({
      categories: this.categoryService.list(),
      allergens: this.allergenService.list(),
      componentTypes: this.componentTypeService.list(),
      pizzaSizes: this.pizzaSizeService.search(),
      ingredients: this.productService.search({
        isPredefinedPizza: false,
        limit: PRODUCT_LOOKUP_LIMIT
      })
    }).subscribe({
      next: data => {
        this.categories.set(data.categories);
        this.allergens.set(data.allergens);
        this.componentTypes.set(data.componentTypes);
        this.pizzaSizes.set(data.pizzaSizes);
        this.ingredients.set(
          [...data.ingredients].sort((a, b) => a.name.localeCompare(b.name))
        );
      },
      error: error => {
        this.referenceErrorKey.set(describeApiError(error).messageKey);
      }
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadErrorKey.set('');

    const filters = this.currentFilters();

    // One extra product tells whether there is a next page.
    this.productService
      .search({ ...filters, limit: this.pageSize + 1, skip: this.skip() })
      .subscribe({
        next: products => {
          this.products.set(products.slice(0, this.pageSize));
          this.hasNextPage.set(products.length > this.pageSize);
          this.filtered.set(this.hasActiveFilters());
          this.loading.set(false);
        },
        error: error => {
          this.products.set([]);
          this.hasNextPage.set(false);
          this.loadErrorKey.set(describeApiError(error).messageKey);
          this.loading.set(false);
        }
      });
  }

  search(): void {
    this.skip.set(0);
    this.load();
  }

  clearFilters(): void {
    this.filterForm.reset();
    this.search();
  }

  previousPage(): void {
    this.skip.update(skip => Math.max(0, skip - this.pageSize));
    this.load();
  }

  nextPage(): void {
    this.skip.update(skip => skip + this.pageSize);
    this.load();
  }

  isAllergenSelected(id: string): boolean {
    return this.form.controls.allergenCodes.value.includes(id);
  }

  toggleAllergen(id: string, checked: boolean): void {
    const control = this.form.controls.allergenCodes;
    const others = control.value.filter(value => value !== id);

    control.setValue(checked ? [...others, id] : others);
    control.markAsDirty();
  }

  isPizza(product: Product): boolean {
    return isPredefinedPizza(product);
  }

  startEdit(product: Product): void {
    this.editing.set(product);
    this.saveErrorKey.set('');
    this.form.controls.isPizzaComponent.enable();
    this.setPizzaMode(isPredefinedPizza(product));

    this.form.reset({
      name: product.name,
      description: product.description,
      categoryCode: product.categoryCode,
      allergenCodes: [...product.allergenCodes],
      isSellable: product.isSellable,
      price: product.sellingInformation?.price ?? null,
      isPizzaComponent: product.pizzaComponentTypeCode !== null,
      pizzaComponentTypeCode: product.pizzaComponentTypeCode ?? '',
      stockControlled: product.stockInformation !== null,
      stockUnits: null,
      stockUnitsPerSale: product.sellingInformation?.stockUnitsConsumed ?? null,
      productionMode: product.productionMode ?? '',
      measurementUnit: product.measurementUnit ?? 'UNIT'
    });

    this.recipeItems.set(
      (product.recipe?.items ?? []).map(item => ({ ...item }))
    );
    this.recipeErrorKey.set('');
    this.pizzaComponents.set([...(product.defaultPizzaConfiguration?.components ?? [])]);
    this.componentsError.set(null);
    this.resetImage(product.imageUrl ?? null);
    this.sizeStockUnits.set({});
    this.sizeStockErrorKey.set('');

    if (product.componentSizeConfigurations.length > 0) {
      this.form.controls.isPizzaComponent.disable();
    }

    this.updateConditionalValidators();
    this.openForm();
  }

  // A new product, in an empty form.
  openNew(): void {
    this.editing.set(null);
    this.saveErrorKey.set('');
    this.resetForm();
    this.openForm();
  }

  // Closes the form (Cancel, ×, Escape) and forgets what was typed.
  cancelEdit(): void {
    this.editing.set(null);
    this.saveErrorKey.set('');
    this.resetForm();
    this.closeForm();
  }

  private openForm(): void {
    this.formOpen.set(true);
    const dialog = this.formDialog().nativeElement;

    if (!dialog.open) {
      dialog.showModal?.();
    }

    dialog.scrollTop = 0;
    setTimeout(() => this.nameInput()?.nativeElement.focus());
  }

  private closeForm(): void {
    this.formOpen.set(false);
    const dialog = this.formDialog().nativeElement;

    if (dialog.open) {
      dialog.close?.();
    }
  }

  // True when the product being edited already has stock control:
  // its quantity is then changed on the stock page.
  hasExistingStock(): boolean {
    return this.editing()?.stockInformation != null;
  }

  // A product with size configurations must remain a pizza component.
  hasSizeConfigurations(): boolean {
    return (this.editing()?.componentSizeConfigurations.length ?? 0) > 0;
  }

  save(): void {
    if (this.saving()) {
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    if (this.pizzaMode()) {
      const ruleError = this.checkComponentRules(this.pizzaComponents());

      if (ruleError) {
        this.componentsError.set(ruleError);
        return;
      }
    } else {
      const recipeError = this.checkRecipe();

      if (recipeError) {
        this.recipeErrorKey.set(recipeError);
        return;
      }

      const sizesWithoutStock = this.sizesNeedingStock().some(size => {
        const units = this.sizeStockUnits()[size.pizzaSizeCode];
        return units === null || units === undefined || !Number.isInteger(units) || units < 0;
      });

      if (sizesWithoutStock) {
        this.sizeStockErrorKey.set('management.products.sizeStock.required');
        return;
      }
    }

    const editing = this.editing();
    const pizza = this.pizzaMode();

    this.saving.set(true);
    this.saveErrorKey.set('');

    const request = (pizza ? this.savePizza(editing) : this.saveProduct(editing)).pipe(
      switchMap(product => this.saveImage(product))
    );

    request.subscribe({
      next: product => {
        this.saving.set(false);
        this.editing.set(null);
        this.resetForm();
        this.closeForm();
        this.feedback.success(
          editing ? 'management.products.updated' : 'management.products.created',
          { name: product.name }
        );

        this.load();
        // New or renamed products appear among the recipe ingredients.
        this.loadReferenceData();
      },
      error: error => {
        // The typed values are kept so the user can correct them.
        this.saving.set(false);

        const apiError = describeApiError(error);

        if (apiError.kind === 'notFound') {
          this.editing.set(null);
          this.resetForm();
          this.closeForm();
          this.feedback.error('management.products.notFound');
          this.load();
        } else if (apiError.kind === 'conflict') {
          this.saveErrorKey.set(pizza ? 'management.predefinedPizzas.conflict' : 'management.products.conflict');
        } else if (apiError.kind === 'validation') {
          this.saveErrorKey.set(pizza ? 'management.predefinedPizzas.rejected' : 'management.products.rejected');
        } else {
          this.saveErrorKey.set(apiError.messageKey);
        }
      }
    });
  }

  async toggleActive(product: Product): Promise<void> {
    if (this.togglingId()) {
      return;
    }

    if (product.active) {
      const pizza = isPredefinedPizza(product);
      const confirmed = await this.confirmation.confirm({
        titleKey: pizza ? 'management.predefinedPizzas.deactivateTitle' : 'management.products.deactivateTitle',
        messageKey: pizza ? 'management.predefinedPizzas.deactivateMessage' : 'management.products.deactivateMessage',
        confirmKey: 'management.products.deactivate',
        params: { name: product.name }
      });

      if (!confirmed) {
        return;
      }
    }

    this.togglingId.set(product.id);

    const request = product.active
      ? this.productService.deactivate(product.id)
      : this.productService.activate(product.id);

    request.subscribe({
      next: updated => {
        this.togglingId.set(null);
        this.feedback.success(
          updated.active ? 'management.products.activated' : 'management.products.deactivated',
          { name: updated.name }
        );

        this.load();
        // Inactive components leave the pizza selectors.
        this.loadReferenceData();
      },
      error: error => {
        this.togglingId.set(null);

        const apiError = describeApiError(error);

        if (apiError.kind === 'notFound') {
          this.feedback.error('management.products.notFound');
          this.load();
        } else {
          this.feedback.error(apiError.messageKey);
        }
      }
    });
  }

  // ------------------------------------------------------------- pizzas

  isPizzaComponent(id: string): boolean {
    return this.pizzaComponents().includes(id);
  }

  togglePizzaComponent(id: string, checked: boolean): void {
    this.pizzaComponents.update(ids => {
      const others = ids.filter(value => value !== id);
      return checked ? [...others, id] : others;
    });
    this.componentsError.set(null);
  }

  // The allergens of a pizza are its own plus those of its components.
  productAllergens(product: Product): string {
    const ids = new Set(product.allergenCodes);

    for (const id of product.defaultPizzaConfiguration?.components ?? []) {
      for (const allergenCode of this.productsById().get(id)?.allergenCodes ?? []) {
        ids.add(allergenCode);
      }
    }

    return this.allergenList([...ids]);
  }

  // Same rules as the back end: each component type has a minimum and
  // an optional maximum number of components in a default configuration.
  checkComponentRules(ids: string[]): ErrorMessage | null {
    if (ids.length === 0) {
      return { key: 'management.predefinedPizzas.componentsRequired' };
    }

    for (const type of this.componentTypes()) {
      const count = ids.filter(
        id => this.productsById().get(id)?.pizzaComponentTypeCode === type.code
      ).length;

      const min = type.minComponents ?? 0;
      const max = type.maxComponents ?? null;

      if (count < min) {
        return {
          key: 'management.predefinedPizzas.tooFewComponents',
          params: { type: type.name, min }
        };
      }

      if (max !== null && count > max) {
        return {
          key: 'management.predefinedPizzas.tooManyComponents',
          params: { type: type.name, max }
        };
      }
    }

    return null;
  }

  // ------------------------------------------------------------- display

  categoryName(id: string): string {
    return this.categoryNames().get(id) ?? '—';
  }

  componentTypeName(id: string | null): string {
    return id ? (this.componentTypeNames().get(id) ?? '—') : '';
  }

  allergenList(ids: string[]): string {
    return ids
      .map(id => this.allergenNames().get(id))
      .filter((name): name is string => !!name)
      .sort((a, b) => a.localeCompare(b))
      .join(', ');
  }

  private setPizzaMode(pizza: boolean): void {
    if (this.pizzaMode() === pizza) {
      return;
    }

    this.pizzaMode.set(pizza);
    this.componentsError.set(null);
    this.updateConditionalValidators();
  }

  private saveProduct(editing: Product | null): Observable<Product> {
    return editing
      ? this.productService.update(editing.id, this.toChanges(editing))
      : this.productService.create(this.toChanges(null));
  }

  // A pizza is created with its components (BCK10); afterwards its data goes
  // through the product API and its components through the configuration API.
  private savePizza(editing: Product | null): Observable<Product> {
    const value = this.form.getRawValue();
    // A pizza's allergens come from its components, so none are chosen here
    // (extra allergens of an existing pizza are kept as they are).
    const details = {
      name: value.name.trim(),
      description: value.description.trim(),
      categoryCode: value.categoryCode
    };
    const components = this.pizzaComponents();

    if (!editing) {
      return this.pizzaService.create({ ...details, allergenCodes: [], components });
    }

    const previous = editing.defaultPizzaConfiguration?.components ?? [];
    const componentsChanged =
      previous.length !== components.length ||
      previous.some(id => !components.includes(id));

    return this.productService.update(editing.id, details).pipe(
      switchMap(updated => componentsChanged
        ? this.pizzaService.updateDefaultConfiguration(editing.id, components).pipe(
          map(() => ({ ...updated, defaultPizzaConfiguration: { components } }))
        )
        : of(updated))
    );
  }

  private currentFilters(): ProductFilters {
    const value = this.filterForm.getRawValue();

    return {
      name: value.name,
      categoryCode: value.categoryCode,
      allergenCode: value.allergenCode,
      isSellable: value.kind === 'sellable' ? true : undefined,
      isPizzaComponent: value.kind === 'component' ? true : undefined,
      stockControlled: value.kind === 'stock' ? true : undefined,
      isPredefinedPizza: value.kind === 'pizza' ? true : undefined,
      active: value.active === '' ? undefined : value.active === 'true'
    };
  }

  private hasActiveFilters(): boolean {
    return Object.values(this.filterForm.getRawValue()).some(
      value => String(value).trim() !== ''
    );
  }

  private toChanges(editing: Product | null): ProductChanges {
    const value = this.form.getRawValue();

    const changes: ProductChanges = {
      name: value.name.trim(),
      description: value.description.trim(),
      categoryCode: value.categoryCode,
      allergenCodes: value.allergenCodes,
      isSellable: value.isSellable,
      sellingInformation: value.isSellable
        ? {
          price: Number(value.price),
          stockUnitsConsumed: value.stockControlled && value.stockUnitsPerSale !== null
            ? Number(value.stockUnitsPerSale)
            : null
        }
        : null,
      pizzaComponentTypeCode: value.isPizzaComponent ? value.pizzaComponentTypeCode : null,
      productionMode: value.productionMode || null,
      measurementUnit: value.measurementUnit,
      // Only internally produced pizza components have a recipe.
      recipe: this.showsRecipe() && this.recipeItems().length > 0
        ? {
          items: this.recipeItems().map(item => ({
            productId: item.productId,
            quantity: Number(item.quantity)
          }))
        }
        : null
    };

    const wasStockControlled = editing?.stockInformation != null;
    const sizes = this.sizesNeedingStock();

    if (sizes.length > 0) {
      changes.componentSizeStockUnits = sizes.map(size => ({
        pizzaSizeCode: size.pizzaSizeCode,
        stockUnitsConsumed: Number(this.sizeStockUnits()[size.pizzaSizeCode])
      }));
    }

    // The stock quantity is only sent when stock control starts or stops.
    if (value.stockControlled && !wasStockControlled) {
      changes.stockInformation = { stockUnits: Number(value.stockUnits) };
    } else if (!value.stockControlled && wasStockControlled) {
      changes.stockInformation = null;
    }

    return changes;
  }

  private resetForm(): void {
    this.form.controls.isPizzaComponent.enable();
    this.setPizzaMode(false);

    this.form.reset({
      name: '',
      description: '',
      categoryCode: '',
      allergenCodes: [],
      isSellable: true,
      price: null,
      isPizzaComponent: false,
      pizzaComponentTypeCode: '',
      stockControlled: false,
      stockUnits: null,
      stockUnitsPerSale: null,
      productionMode: '',
      measurementUnit: 'UNIT'
    });

    this.recipeItems.set([]);
    this.recipeErrorKey.set('');
    this.pizzaComponents.set([]);
    this.componentsError.set(null);
    this.resetImage(null);
    this.sizeStockUnits.set({});
    this.sizeStockErrorKey.set('');
    this.updateConditionalValidators();
  }

  // ------------------------------------------------------- stock per size

  // Sizes already configured for the component being edited, when stock
  // control is being turned on: each must say how much stock it consumes.
  sizesNeedingStock(): { pizzaSizeCode: string; name: string }[] {
    const editing = this.editing();
    const value = this.form.getRawValue();

    if (!editing || this.pizzaMode() || editing.stockInformation !== null || !value.stockControlled || !value.isPizzaComponent) {
      return [];
    }

    return editing.componentSizeConfigurations.map(configuration => ({
      pizzaSizeCode: configuration.pizzaSizeCode,
      name: this.pizzaSizes().find(size => size.code === configuration.pizzaSizeCode)?.name ?? '—'
    }));
  }

  setSizeStockUnits(pizzaSizeCode: string, value: string): void {
    this.sizeStockUnits.update(units => ({
      ...units,
      [pizzaSizeCode]: value === '' ? null : Number(value)
    }));
    this.sizeStockErrorKey.set('');
  }

  // ---------------------------------------------------------------- image

  chooseImage(input: HTMLInputElement): void {
    const file = input.files?.[0] ?? null;

    // The same file can be chosen again after an error.
    input.value = '';

    if (!file) {
      return;
    }

    if (!PRODUCT_IMAGE_TYPES.includes(file.type)) {
      this.imageErrorKey.set('management.products.image.invalidType');
      return;
    }

    if (file.size > PRODUCT_IMAGE_MAX_SIZE) {
      this.imageErrorKey.set('management.products.image.tooLarge');
      return;
    }

    this.revokePreview();
    this.imageFile.set(file);
    this.imagePreview.set(URL.createObjectURL(file));
    this.imageRemoved.set(false);
    this.imageErrorKey.set('');
  }

  removeImage(): void {
    this.revokePreview();
    this.imageFile.set(null);
    this.imagePreview.set(null);
    this.imageRemoved.set(true);
    this.imageErrorKey.set('');
  }

  private resetImage(currentUrl: string | null): void {
    this.revokePreview();
    this.imageFile.set(null);
    this.imagePreview.set(currentUrl);
    this.imageRemoved.set(false);
    this.imageErrorKey.set('');
  }

  private revokePreview(): void {
    const preview = this.imagePreview();

    if (preview?.startsWith('blob:')) {
      URL.revokeObjectURL(preview);
    }
  }

  // The product is already saved: a failed upload is reported without
  // undoing it, and the picture can be chosen again.
  private saveImage(product: Product): Observable<Product> {
    if (!product.isSellable) {
      return of(product);
    }

    const file = this.imageFile();
    const removeCurrent = this.imageRemoved() && !!this.editing()?.imageUrl;

    if (!file && !removeCurrent) {
      return of(product);
    }

    const request: Observable<Pick<Product, 'imageUrl' | 'thumbnailUrl'>> = file
      ? this.productService.uploadImage(product.id, file).pipe(
        map(result => ({ imageUrl: result.imageUrl, thumbnailUrl: result.thumbnailUrl ?? null })))
      : this.productService.removeImage(product.id).pipe(map(() => ({ imageUrl: null, thumbnailUrl: null })));

    return request.pipe(
      map(urls => ({ ...product, ...urls })),
      catchError(() => {
        this.feedback.error('management.products.image.saveFailed', { name: product.name });
        return of(product);
      })
    );
  }

  // ---------------------------------------------------------------- recipe

  addRecipeItem(): void {
    this.recipeItems.update(items => [...items, { productId: '', quantity: 1 }]);
    this.recipeErrorKey.set('');
  }

  removeRecipeItem(index: number): void {
    this.recipeItems.update(items => items.filter((_, position) => position !== index));
    this.recipeErrorKey.set('');
  }

  setRecipeProduct(index: number, productId: string): void {
    this.recipeItems.update(items =>
      items.map((item, position) => (position === index ? { ...item, productId } : item))
    );
    this.recipeErrorKey.set('');
  }

  setRecipeQuantity(index: number, quantity: string): void {
    this.recipeItems.update(items =>
      items.map((item, position) =>
        position === index ? { ...item, quantity: quantity === '' ? null : Number(quantity) } : item
      )
    );
    this.recipeErrorKey.set('');
  }

  // Measure of a recipe ingredient, shown next to its quantity.
  ingredientUnit(productId: string): MeasurementUnit {
    return this.productsById().get(productId)?.measurementUnit ?? 'UNIT';
  }

  // Only pizzas have a BOM, defined by their components (forum clarification).
  // A recipe is the composition of an internally produced pizza component
  // (an aggregate such as a dough), as used by planning (AI01/AI06).
  // Signal-backed so the zoneless view also updates when the form is patched.
  private readonly internalComponent = signal(false);

  readonly showsRecipe = computed(
    () => !this.pizzaMode() && this.internalComponent()
  );

  // Ingredients are pizza components too (raw materials or other aggregates),
  // and a product cannot be an ingredient of its own recipe.
  recipeOptions(): Product[] {
    const editingId = this.editing()?.id;

    return this.ingredients().filter(
      product => product.id !== editingId && product.pizzaComponentTypeCode !== null
    );
  }

  // Same rules as the back end: every row has a product, a positive whole
  // quantity, and no product appears twice. Cycles are checked by the back end.
  private checkRecipe(): string {
    if (!this.showsRecipe()) {
      return '';
    }

    const items = this.recipeItems();

    if (items.some(item => !item.productId)) {
      return 'management.products.recipe.productRequired';
    }

    if (items.some(item => !Number.isInteger(item.quantity) || (item.quantity ?? 0) < 1)) {
      return 'management.products.recipe.quantityInvalid';
    }

    if (new Set(items.map(item => item.productId)).size !== items.length) {
      return 'management.products.recipe.duplicate';
    }

    return '';
  }

  private updateConditionalValidators(): void {
    const controls = this.form.controls;
    const value = this.form.getRawValue();
    // A pizza has no price, component type or stock of its own.
    const product = !this.pizzaMode();

    controls.price.setValidators(
      product && value.isSellable ? [Validators.required, Validators.min(0)] : null
    );

    controls.pizzaComponentTypeCode.setValidators(
      product && value.isPizzaComponent ? Validators.required : null
    );

    const needsInitialStock = product && value.stockControlled && !this.hasExistingStock();

    controls.stockUnits.setValidators(
      needsInitialStock ? [Validators.required, Validators.min(0), integer] : null
    );

    controls.stockUnitsPerSale.setValidators(
      product && value.isSellable && value.stockControlled
        ? [Validators.required, Validators.min(1), integer]
        : null
    );

    for (const control of [
      controls.price,
      controls.pizzaComponentTypeCode,
      controls.stockUnits,
      controls.stockUnitsPerSale
    ]) {
      control.updateValueAndValidity({ emitEvent: false });
    }

    this.form.updateValueAndValidity({ emitEvent: false });
  }
}
