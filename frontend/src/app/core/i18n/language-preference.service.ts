import { Injectable, inject, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

export type AppLanguage = 'en' | 'pt';

@Injectable({
  providedIn: 'root',
})
export class LanguagePreferenceService {
  private readonly transloco = inject(TranslocoService);
  private readonly storageKey = 'laprizza.language';

  private readonly currentLanguage = signal<AppLanguage>(
    this.getStoredLanguage()
  );

  readonly language = this.currentLanguage.asReadonly();

  constructor() {
    this.setLanguage(this.language());
  }

  setLanguage(language: AppLanguage): void {
    this.currentLanguage.set(language);
    this.transloco.setActiveLang(language);

    if (typeof document !== 'undefined') {
      document.documentElement.lang =
        language === 'pt' ? 'pt-PT' : 'en';
    }

    try {
      localStorage.setItem(this.storageKey, language);
    } catch {
      // Continuar sem persistência.
    }
  }

  private getStoredLanguage(): AppLanguage {
    try {
      return localStorage.getItem(this.storageKey) === 'pt'
        ? 'pt'
        : 'en';
    } catch {
      return 'en';
    }
  }
}