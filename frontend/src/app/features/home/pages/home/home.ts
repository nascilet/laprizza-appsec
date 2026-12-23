import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import gsap from 'gsap';
import { catchError, map, of } from 'rxjs';

import {
  CatalogueEntry,
  CatalogueService,
} from '../../../management/catalogue/catalogue.service';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import { CatalogueGrid } from '../../../catalogue/components/catalogue-grid/catalogue-grid';
import { MenuSection, toSections } from '../../../catalogue/menu-sections';
import { ProductDetail } from '../../../catalogue/components/product-detail/product-detail';

type CatalogueState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'loaded'; entries: CatalogueEntry[] };

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [TranslocoPipe, LoadingIndicator, CatalogueGrid, ProductDetail],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home implements AfterViewInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);

  // Products offered for sale (BCK11): the menu.
  readonly catalogue = toSignal(
    inject(CatalogueService)
      .search({ limit: 100 })
      .pipe(
        map((entries): CatalogueState => ({ status: 'loaded', entries })),
        catchError(() => of<CatalogueState>({ status: 'error' }))
      ),
    { initialValue: { status: 'loading' } as CatalogueState }
  );

  private readonly entries = computed(() => {
    const state = this.catalogue();
    return state.status === 'loaded' ? state.entries : [];
  });

  readonly sections = computed(() => toSections(this.entries()));

  // The product whose details are open, if any.
  readonly detail = signal<CatalogueEntry | null>(null);

  private readonly selectedId = signal<string | null>(null);

  // Category shown in the menu: the one picked, or the first.
  readonly selected = computed(() => {
    const sections = this.sections();
    return (
      sections.find(section => section.id === this.selectedId()) ??
      sections[0] ??
      null
    );
  });

  readonly selectedIndex = computed(() => {
    const selected = this.selected();
    return selected ? this.sections().indexOf(selected) : 0;
  });

  constructor() {
    // Coming from another page with #menu: the bands only exist once the
    // catalogue is loaded, so scroll again when it is.
    effect(() => {
      if (
        this.catalogue().status === 'loaded' &&
        this.route.snapshot.fragment === 'menu'
      ) {
        setTimeout(() => this.scrollToId('menu'));
      }
    });
  }

  sectionAnchor(section: MenuSection): string {
    return `category-${section.id}`;
  }

  selectSection(section: MenuSection): void {
    this.selectedId.set(section.id);
  }

  // Arrow keys move between the category tabs.
  moveSelection(step: number, event: Event): void {
    const sections = this.sections();

    if (!sections.length) return;

    const next =
      sections[(this.selectedIndex() + step + sections.length) % sections.length];

    this.selectSection(next);
    document.getElementById(`${this.sectionAnchor(next)}-tab`)?.focus();
    event.preventDefault();
  }

  private scrollToId(id: string): void {
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  @ViewChild('pizza', { static: true })
  private pizza!: ElementRef<HTMLDivElement>;

  @ViewChild('heroVisual', { static: true })
  private heroVisual!: ElementRef<HTMLDivElement>;

  @ViewChild('tomato', { static: true })
  private tomato!: ElementRef<HTMLImageElement>;

  @ViewChild('oil', { static: true })
  private oil!: ElementRef<HTMLImageElement>;

  @ViewChild('crumbsBack', { static: true })
  private crumbsBack!: ElementRef<HTMLImageElement>;

  @ViewChild('crumbsFront', { static: true })
  private crumbsFront!: ElementRef<HTMLImageElement>;

  @ViewChild('herbsBack', { static: true })
  private herbsBack!: ElementRef<HTMLImageElement>;

  @ViewChild('herbsFront', { static: true })
  private herbsFront!: ElementRef<HTMLImageElement>;

  private hoverTimeline?: gsap.core.Timeline;
  private exitTimeline?: gsap.core.Timeline;

  private isHovered = false;
  private reducedMotion = false;

  /*
   * Máscara alpha do PNG original.
   * A deteção utiliza esta máscara fixa,
   * nunca a pizza transformada pelo GSAP.
   */
  private pizzaAlphaData: Uint8ClampedArray | null = null;
  private pizzaImageWidth = 0;
  private pizzaImageHeight = 0;

  private readonly alphaThreshold = 40;

  private readonly motionPreference =
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  private get particles(): HTMLImageElement[] {
    return [
      this.tomato.nativeElement,
      this.oil.nativeElement,
      this.crumbsBack.nativeElement,
      this.crumbsFront.nativeElement,
      this.herbsBack.nativeElement,
      this.herbsFront.nativeElement,
    ];
  }

  ngAfterViewInit(): void {
    this.reducedMotion =
      this.motionPreference?.matches ?? false;

    this.loadPizzaHitMap();

    gsap.set(this.pizza.nativeElement, {
      x: 0,
      y: 0,
      rotation: 0,
      rotationY: 0,
      scale: 1,
    });

    this.resetParticles();
  }

  ngOnDestroy(): void {
    this.hoverTimeline?.kill();
    this.exitTimeline?.kill();

    gsap.killTweensOf([
      this.pizza.nativeElement,
      ...this.particles,
    ]);
  }

  /*
   * Lê a transparência do PNG uma única vez.
   */
  private loadPizzaHitMap(): void {
    const image = new Image();

    image.onload = () => {
      const canvas = document.createElement('canvas');

      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;

      const context = canvas.getContext('2d', {
        willReadFrequently: true,
      });

      if (!context) return;

      context.drawImage(image, 0, 0);

      try {
        this.pizzaAlphaData = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        ).data;

        this.pizzaImageWidth = canvas.width;
        this.pizzaImageHeight = canvas.height;
      } catch (error) {
        console.error(
          'Não foi possível carregar a máscara da pizza.',
          error
        );
      }
    };

    image.onerror = () => {
      console.error(
        'Não foi possível carregar hero-pizza.png.'
      );
    };

    image.src = '/images/home/hero-pizza.webp';
  }

  /*
   * Verifica se o rato está sobre um píxel
   * visível da pizza ORIGINAL.
   *
   * Usa o retângulo fixo .hero-visual,
   * e não o getBoundingClientRect() da pizza
   * animada, evitando oscilações no hover.
   */
  private isPointerOverVisiblePizza(
    event: PointerEvent
  ): boolean {
    if (
      !this.pizzaAlphaData ||
      !this.pizzaImageWidth ||
      !this.pizzaImageHeight
    ) {
      return false;
    }

    const rect =
      this.heroVisual.nativeElement.getBoundingClientRect();

    const scale = Math.min(
      rect.width / this.pizzaImageWidth,
      rect.height / this.pizzaImageHeight
    );

    const displayedWidth = this.pizzaImageWidth * scale;
    const displayedHeight = this.pizzaImageHeight * scale;

    const offsetX = (rect.width - displayedWidth) / 2;
    const offsetY = (rect.height - displayedHeight) / 2;

    const localX = event.clientX - rect.left - offsetX;
    const localY = event.clientY - rect.top - offsetY;

    if (
      localX < 0 ||
      localY < 0 ||
      localX >= displayedWidth ||
      localY >= displayedHeight
    ) {
      return false;
    }

    const imageX = Math.floor(localX / scale);
    const imageY = Math.floor(localY / scale);

    const alphaIndex =
      (imageY * this.pizzaImageWidth + imageX) * 4 + 3;

    return (
      this.pizzaAlphaData[alphaIndex] >
      this.alphaThreshold
    );
  }

  /*
   * Único ponto de entrada da deteção.
   */
  onPizzaPointerMove(event: PointerEvent): void {
    if (
      event.pointerType !== 'mouse' ||
      this.reducedMotion
    ) {
      return;
    }

    const overPizza =
      this.isPointerOverVisiblePizza(event);

    if (overPizza && !this.isHovered) {
      this.onPizzaEnter();
    } else if (!overPizza && this.isHovered) {
      this.onPizzaLeave();
    }
  }

  /*
   * Se o rato sair completamente do contentor,
   * desativa imediatamente o hover.
   */
  onPizzaPointerLeave(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;

    this.onPizzaLeave();
  }

  private resetParticles(): void {
    gsap.set(this.particles, {
      opacity: 0,
      x: 0,
      y: 0,
      rotation: 0,
      scale: 1,
    });
  }

  private onPizzaEnter(): void {
    if (this.isHovered || this.reducedMotion) return;

    this.isHovered = true;

    this.exitTimeline?.kill();
    this.hoverTimeline?.kill();

    /*
     * Limpa a posição das partículas antes
     * de iniciar uma nova animação.
     */
    this.resetParticles();

    this.playHoverAnimation();
  }

  private playHoverAnimation(): void {
    const timeline = gsap.timeline();

    this.hoverTimeline = timeline;

    /*
     * A pizza sobe e inclina.
     * Mantém a posição enquanto houver hover.
     */
    timeline.to(
      this.pizza.nativeElement,
      {
        y: -38,
        x: 8,
        rotation: -3,
        rotationY: -5,
        scale: 1.045,
        duration: 0.8,
        ease: 'power3.out',
        overwrite: true,
      },
      0
    );

    /*
     * As partículas aparecem e ficam
     * suspensas, sem desaparecer sozinhas.
     */
    timeline.fromTo(
      this.tomato.nativeElement,
      {
        opacity: 0,
        y: 35,
        rotation: -6,
        scale: 0.8,
      },
      {
        opacity: 0.95,
        y: -50,
        rotation: 5,
        scale: 1,
        duration: 0.75,
        ease: 'power3.out',
      },
      0.08
    );

    timeline.fromTo(
      this.oil.nativeElement,
      {
        opacity: 0,
        y: 25,
        rotation: 4,
        scale: 0.8,
      },
      {
        opacity: 0.85,
        y: -45,
        rotation: -4,
        scale: 1,
        duration: 0.7,
        ease: 'power3.out',
      },
      0.12
    );

    timeline.fromTo(
      this.crumbsBack.nativeElement,
      {
        opacity: 0,
        y: 20,
        rotation: -4,
        scale: 0.85,
      },
      {
        opacity: 0.7,
        y: -35,
        rotation: 5,
        scale: 1,
        duration: 0.8,
        ease: 'power2.out',
      },
      0.1
    );

    timeline.fromTo(
      this.crumbsFront.nativeElement,
      {
        opacity: 0,
        y: 20,
        rotation: 5,
        scale: 0.85,
      },
      {
        opacity: 0.8,
        y: -45,
        rotation: -5,
        scale: 1,
        duration: 0.8,
        ease: 'power2.out',
      },
      0.15
    );

    timeline.fromTo(
      this.herbsBack.nativeElement,
      {
        opacity: 0,
        y: 35,
        rotation: -10,
        scale: 0.8,
      },
      {
        opacity: 0.85,
        y: -55,
        rotation: 8,
        scale: 1,
        duration: 0.85,
        ease: 'power3.out',
      },
      0.16
    );

    timeline.fromTo(
      this.herbsFront.nativeElement,
      {
        opacity: 0,
        y: 30,
        rotation: 8,
        scale: 0.8,
      },
      {
        opacity: 0.95,
        y: -60,
        rotation: -8,
        scale: 1,
        duration: 0.85,
        ease: 'power3.out',
      },
      0.2
    );
  }

  private onPizzaLeave(): void {
    if (!this.isHovered) return;

    this.isHovered = false;

    this.hoverTimeline?.kill();
    this.exitTimeline?.kill();

    const timeline = gsap.timeline();

    this.exitTimeline = timeline;

    /*
     * Partículas desaparecem rapidamente.
     */
    timeline.to(
      this.particles,
      {
        opacity: 0,
        y: '+=30',
        duration: 0.2,
        ease: 'power2.out',
        overwrite: true,
      },
      0
    );

    /*
     * Pizza regressa suavemente.
     * Começa ao mesmo tempo das partículas.
     */
    timeline.to(
      this.pizza.nativeElement,
      {
        x: 0,
        y: 0,
        rotation: 0,
        rotationY: 0,
        scale: 1,
        duration: 0.65,
        ease: 'power2.out',
        overwrite: true,
      },
      0
    );
  }
}