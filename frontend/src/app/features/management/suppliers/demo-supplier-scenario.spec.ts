import { buildDemoSupplierScenario, ExportedProduct } from './demo-supplier-scenario';

const product = (id: string, values: Partial<ExportedProduct> = {}): ExportedProduct => ({
  id,
  name: id,
  productionMode: 'PURCHASED',
  stockUnits: 1000,
  sellingPrice: null,
  stockUnitsPerSale: null,
  ...values
});

describe('buildDemoSupplierScenario', () => {
  it('creates offers only for purchased products, with the exported identifiers', () => {
    const scenario = buildDemoSupplierScenario({
      products: [product('flour'), product('dough', { productionMode: 'INTERNAL' }), product('cola', { stockUnits: 48, sellingPrice: 2, stockUnitsPerSale: 1 })]
    });

    expect(scenario.source).toBe('MANUAL');
    expect(scenario.products.map(p => p.productId)).toEqual(['flour', 'cola']);
  });

  it('gives every product an offer from each of the three suppliers, all valid', () => {
    const scenario = buildDemoSupplierScenario({ products: [product('a', { stockUnits: 25000 }), product('b', { stockUnits: 6 }), product('c')] });
    const supplierIds = new Set(scenario.suppliers.map(s => s.id));

    for (const { offers } of scenario.products) {
      expect(offers.length).toBe(3);
      expect(new Set(offers.map(o => o['supplierId'])).size).toBe(offers.length);
      for (const offer of offers) {
        expect(supplierIds.has(offer['supplierId'] as string)).toBe(true);
        expect(Number.isInteger(offer['stockUnits']) && (offer['stockUnits'] as number) > 0).toBe(true);
        expect(offer['priceEur'] as number).toBeGreaterThan(0);
        expect(offer['leadTimeDays'] as number).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('makes the bulk offer cheaper per stock unit than the small one', () => {
    const [{ offers }] = buildDemoSupplierScenario({ products: [product('flour', { stockUnits: 25000 })] }).products;
    const perUnit = (o: Record<string, unknown>) => (o['priceEur'] as number) / (o['stockUnits'] as number);
    expect(perUnit(offers[2])).toBeLessThan(perUnit(offers[0]));
  });

  it('states a supply limit except in some offers, so every supplier can be chosen', () => {
    const { products, suppliers } = buildDemoSupplierScenario({ products: Array.from({ length: 10 }, (_, i) => product(`p${i}`)) });
    const offers = products.flatMap(p => p.offers) as Record<string, unknown>[];
    const limited = offers.filter(offer => offer['supplyLimit'] !== undefined);

    expect(new Set(limited.map(offer => offer['supplierId'])).size).toBe(suppliers.length);
    expect(offers.length - limited.length).toBe(2);
    for (const offer of limited) {
      expect((offer['supplyLimit'] as number) % (offer['stockUnits'] as number)).toBe(0);
    }
  });
});
