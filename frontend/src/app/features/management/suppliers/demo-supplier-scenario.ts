// WEB07: builds a simulated supplier JSON document from the product export
// (GET /api/planning-exports/products), so a demonstration scenario uses the
// real product identifiers. Prices and package sizes are illustrative values,
// derived deterministically from each product; the document is labelled
// MANUAL, so the back end marks every offer as simulated. Nothing is saved
// here: the document still goes through preview and explicit confirmation.

export interface ExportedProduct {
  id: string;
  name: string;
  productionMode: 'INTERNAL' | 'PURCHASED' | null;
  stockUnits: number | null;
  sellingPrice: number | null;
  stockUnitsPerSale: number | null;
}

export interface ProductExport {
  products: ExportedProduct[];
}

const SUPPLIERS = [
  { id: 'demo-fresh-market', name: 'Fresh Market (simulated)' },
  { id: 'demo-wholesale', name: 'Wholesale Foods (simulated)' },
  { id: 'demo-local-farm', name: 'Local Farm (simulated)' }
];

// Small package, fast and expensive; bulk package, cheap and slow.
// limit: packages the supplier can provide.
const PACKAGES = [
  { size: 1, factor: 1, leadTimeDays: 1, limit: 40 },
  { size: 2, factor: 0.95, leadTimeDays: 2, limit: 30 },
  { size: 5, factor: 0.85, leadTimeDays: 3, limit: 20 }
];

const round2 = (value: number) => Math.round(value * 100) / 100;

// Package of about one tenth of the current stock, as a power of ten.
function packageSize(stockUnits: number): number {
  if (stockUnits < 10) return 1;
  return 10 ** Math.max(0, Math.floor(Math.log10(stockUnits)) - 1);
}

// Price of one stock unit, in EUR.
function unitCost(product: ExportedProduct, index: number, pack: number): number {
  if (product.sellingPrice !== null) {
    // Directly sold item: bought at about 40% of the selling price.
    return (product.sellingPrice * 0.4) / (product.stockUnitsPerSale ?? 1);
  }
  // Grams or millilitres (large packages) cost a few euros per kilo;
  // portions (small packages) cost cents to a euro each.
  return pack >= 10 ? (4 + (index * 37) % 9) / 1000 : 0.4 + (index % 5) * 0.15;
}

export function buildDemoSupplierScenario(document: ProductExport) {
  const purchased = document.products.filter(product => product.productionMode === 'PURCHASED');

  const products = purchased.map((product, index) => {
    const pack = packageSize(product.stockUnits ?? 0);
    const cost = unitCost(product, index, pack);

    // Every product has an offer from each supplier, so that price and lead
    // time are a real choice; which supplier sells the small, medium and bulk
    // package rotates with the product.
    const offers = PACKAGES.map(({ size, factor, leadTimeDays, limit }, position) => {
      const stockUnits = pack * size;

      return {
        supplierId: SUPPLIERS[(index + position) % SUPPLIERS.length].id,
        priceEur: round2(stockUnits * cost * factor),
        stockUnits,
        leadTimeDays,
        // Some suppliers state no limit: the proposals that use them have to
        // be confirmed (AI02, unknown capacity).
        ...(position === 1 && index % 5 === 4 ? {} : { supplyLimit: stockUnits * limit })
      };
    });

    return { productId: product.id, offers };
  });

  return {
    name: 'Demonstration scenario (simulated)',
    source: 'MANUAL',
    suppliers: SUPPLIERS,
    products
  };
}
