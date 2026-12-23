import { CatalogueEntry } from '../management/catalogue/catalogue.service';

type OrderableSize = NonNullable<CatalogueEntry['availableSizes']>[number];

// The orderable size with the lowest price: the one behind the "from" price
// of a predefined pizza, and the size it opens in when ordered or customized.
export function startingSize(entry: CatalogueEntry): OrderableSize | null {
  return (entry.availableSizes ?? []).reduce<OrderableSize | null>(
    (lowest, size) => (lowest === null || size.price < lowest.price ? size : lowest),
    null
  );
}

// The price shown on a card: the price of a directly sold product, or the
// "from" price of a predefined pizza.
export function startingPrice(entry: CatalogueEntry): number | null {
  return entry.price ?? startingSize(entry)?.price ?? null;
}

// Online orders take pizzas only (BCK12: Sprint 3 orders contain pizzas only).
export function canBeOrdered(entry: CatalogueEntry): boolean {
  return entry.isPredefinedPizza && entry.availability !== 'UNAVAILABLE' && startingSize(entry) !== null;
}
