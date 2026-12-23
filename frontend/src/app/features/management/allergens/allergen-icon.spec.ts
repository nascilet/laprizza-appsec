import { allergenIcon } from './allergen-icon';

describe('allergenIcon', () => {
  it('chooses the icon from English names', () => {
    expect(allergenIcon('Eggs')).toBe('egg');
    expect(allergenIcon('Gluten')).toBe('wheat');
    expect(allergenIcon('Milk')).toBe('milk');
    expect(allergenIcon('Soy')).toBe('soy');
  });

  it('chooses the icon from Portuguese names, ignoring accents and case', () => {
    expect(allergenIcon('OVOS')).toBe('egg');
    expect(allergenIcon('Glúten')).toBe('wheat');
    expect(allergenIcon('Sésamo')).toBe('sesame');
    expect(allergenIcon('Frutos de casca rija')).toBe('nut');
  });

  it('matches peanuts before the generic nuts', () => {
    expect(allergenIcon('Peanuts')).toBe('peanut');
    expect(allergenIcon('Amendoim')).toBe('peanut');
    expect(allergenIcon('Tree nuts')).toBe('nut');
  });

  it('falls back to a generic icon for unknown allergens', () => {
    expect(allergenIcon('Kiwi')).toBe('alert');
  });

  it('has an icon for every EU allergen', () => {
    expect(allergenIcon('Celery')).toBe('celery');
    expect(allergenIcon('Aipo')).toBe('celery');
    expect(allergenIcon('Mustard')).toBe('mustard');
    expect(allergenIcon('Lupin')).toBe('lupin');
    expect(allergenIcon('Tremoço')).toBe('lupin');
    expect(allergenIcon('Sulphites')).toBe('sulphites');
    expect(allergenIcon('Sulfitos')).toBe('sulphites');
    expect(allergenIcon('Molluscs')).toBe('mollusc');
    expect(allergenIcon('Crustaceans')).toBe('shrimp');
  });
});
