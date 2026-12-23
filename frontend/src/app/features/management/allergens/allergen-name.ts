import { ChangeDetectorRef, DestroyRef, inject, Pipe, PipeTransform } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

// What the back end sends for an allergen: the name the Manager typed and,
// for the 14 EU allergens, a code it recognised from that name.
export interface NamedAllergen {
  name: string;
  euCode?: string | null;
}

// The EU allergens are translated from their code (allergens.<code> in the
// i18n files), so they show in the visitor's language whatever language the
// Manager used. Any other allergen keeps the name it was given.
export function allergenName(
  allergen: NamedAllergen,
  translate: (key: string) => string
): string {
  if (!allergen.euCode) {
    return allergen.name;
  }

  const key = `allergens.${allergen.euCode}`;
  const translated = translate(key);

  // Translations not loaded yet, or an unknown code: keep the stored name.
  return translated && translated !== key ? translated : allergen.name;
}

// {{ allergen | allergenName }}. Impure like the transloco pipe, and marks the
// view for check when the language or its translations change (OnPush views).
@Pipe({
  name: 'allergenName',
  standalone: true,
  pure: false
})
export class AllergenNamePipe implements PipeTransform {
  private readonly transloco = inject(TranslocoService);

  constructor() {
    const cdr = inject(ChangeDetectorRef);
    const subscription = this.transloco.events$.subscribe(() => cdr.markForCheck());

    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  transform(allergen: NamedAllergen): string {
    return allergenName(allergen, key => this.transloco.translate(key));
  }
}
