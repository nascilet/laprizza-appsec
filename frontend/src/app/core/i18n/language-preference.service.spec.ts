import { TestBed } from '@angular/core/testing';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';

import { LanguagePreferenceService } from './language-preference.service';

// WEB02: English and Portuguese, with the chosen language kept while navigating
// and when the application is opened again.
describe('LanguagePreferenceService', () => {
  const KEY = 'laprizza.language';

  function create(): { service: LanguagePreferenceService; transloco: TranslocoService } {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: {}, pt: {} },
          translocoConfig: { availableLangs: ['en', 'pt'], defaultLang: 'en' },
        }),
      ],
    });

    return {
      service: TestBed.inject(LanguagePreferenceService),
      transloco: TestBed.inject(TranslocoService),
    };
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('starts in English when no language was chosen', () => {
    const { service, transloco } = create();

    expect(service.language()).toBe('en');
    expect(transloco.getActiveLang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('restores the language chosen in a previous visit', () => {
    localStorage.setItem(KEY, 'pt');

    const { service, transloco } = create();

    expect(service.language()).toBe('pt');
    expect(transloco.getActiveLang()).toBe('pt');
    expect(document.documentElement.lang).toBe('pt-PT');
  });

  it('switches the active language, the page language and remembers the choice', () => {
    const { service, transloco } = create();

    service.setLanguage('pt');

    expect(service.language()).toBe('pt');
    expect(transloco.getActiveLang()).toBe('pt');
    expect(document.documentElement.lang).toBe('pt-PT');
    expect(localStorage.getItem(KEY)).toBe('pt');

    service.setLanguage('en');
    expect(localStorage.getItem(KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('ignores an unknown stored value', () => {
    localStorage.setItem(KEY, 'fr');

    expect(create().service.language()).toBe('en');
  });

  it('keeps working when the browser storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    const { service, transloco } = create();
    expect(service.language()).toBe('en');

    expect(() => service.setLanguage('pt')).not.toThrow();
    expect(transloco.getActiveLang()).toBe('pt');
  });

  it('is shared by the whole application, so the language stays the same across pages', () => {
    const { service } = create();

    service.setLanguage('pt');

    expect(TestBed.inject(LanguagePreferenceService).language()).toBe('pt');
  });
});
