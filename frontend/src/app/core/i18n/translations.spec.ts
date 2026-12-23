import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import en from '../../../../public/i18n/en.json';
import pt from '../../../../public/i18n/pt.json';
import { TranslocoHttpLoader } from './transloco-loader';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((all, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string'
      ? { ...all, [path]: value }
      : { ...all, ...flatten(value, path) };
  }, {});
}

const EN = flatten(en as Tree);
const PT = flatten(pt as Tree);

// WEB02: the interface supports English and Portuguese.
describe('Translations', () => {
  it('Portuguese has every English key', () => {
    expect(Object.keys(EN).filter(key => !(key in PT))).toEqual([]);
  });

  it('English has every Portuguese key', () => {
    expect(Object.keys(PT).filter(key => !(key in EN))).toEqual([]);
  });

  it('no translation is empty', () => {
    const empty = [...Object.entries(EN), ...Object.entries(PT)]
      .filter(([, value]) => value.trim() === '')
      .map(([key]) => key);

    expect(empty).toEqual([]);
  });

  it('both languages use the same interpolation parameters', () => {
    const params = (text: string) => (text.match(/{{\s*\w+\s*}}/g) ?? []).map(p => p.replace(/\s/g, '')).sort();

    const different = Object.keys(EN)
      .filter(key => key in PT)
      .filter(key => JSON.stringify(params(EN[key])) !== JSON.stringify(params(PT[key])));

    expect(different).toEqual([]);
  });

  it('covers the shared layout, navigation and feedback texts', () => {
    for (const key of [
      'management.layout.navigation',
      'management.layout.management',
      'management.layout.logout',
      'management.navigation.dashboard',
    ]) {
      expect(EN[key], key).toBeTruthy();
      expect(PT[key], key).toBeTruthy();
    }
  });
});

describe('TranslocoHttpLoader', () => {
  it('loads the language file served with the SPA', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    const loader = TestBed.inject(TranslocoHttpLoader);
    const http = TestBed.inject(HttpTestingController);
    let loaded: unknown;

    loader.getTranslation('pt').subscribe(translation => (loaded = translation));

    const request = http.expectOne('/i18n/pt.json');
    expect(request.request.method).toBe('GET');
    request.flush({ hello: 'Olá' });

    expect(loaded).toEqual({ hello: 'Olá' });
    http.verify();
  });
});
