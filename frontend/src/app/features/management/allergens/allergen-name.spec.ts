import { allergenName } from './allergen-name';

describe('allergenName', () => {
  const translations: Record<string, string> = {
    'allergens.peanuts': 'Amendoins',
    'allergens.milk': 'Leite'
  };
  // Like transloco: a missing key comes back unchanged.
  const translate = (key: string) => translations[key] ?? key;

  it('translates an EU allergen from its code, whatever name it was given', () => {
    expect(allergenName({ name: 'Peanuts', euCode: 'peanuts' }, translate)).toBe('Amendoins');
    expect(allergenName({ name: 'Milk', euCode: 'milk' }, translate)).toBe('Leite');
  });

  it('keeps the stored name of an allergen outside the EU list', () => {
    expect(allergenName({ name: 'Kiwi', euCode: null }, translate)).toBe('Kiwi');
    expect(allergenName({ name: 'Kiwi' }, translate)).toBe('Kiwi');
  });

  it('keeps the stored name while the translation is missing', () => {
    expect(allergenName({ name: 'Celery', euCode: 'celery' }, translate)).toBe('Celery');
  });
});
