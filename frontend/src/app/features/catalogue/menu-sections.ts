import { CatalogueEntry } from '../management/catalogue/catalogue.service';

// Groups the public catalogue by category for the menu on the home page.
export interface MenuSection {
  id: string;
  name: string;
  // Translation key for the categories created on bootstrap, null otherwise.
  labelKey: string | null;
  entries: CatalogueEntry[];
}

// Order of the categories created on bootstrap; any other category follows,
// alphabetically, and products without a category come last.
const CATEGORY_ORDER = [
  'Pizzas',
  'Gourmet Pizzas',
  'Starters',
  'Desserts',
  'Beverages'
];

const UNCATEGORISED = 'uncategorised';

export function toSections(entries: CatalogueEntry[]): MenuSection[] {
  const sections = new Map<string, MenuSection>();

  for (const entry of entries) {
    const id = entry.category?.code ?? UNCATEGORISED;
    let section = sections.get(id);

    if (!section) {
      const name = entry.category?.name ?? '';
      const known = CATEGORY_ORDER.includes(name);

      section = {
        id,
        name,
        labelKey: !entry.category
          ? 'catalogue.categories.other'
          : known
            ? `catalogue.categories.${name.replace(/\s+/g, '')}`
            : null,
        entries: []
      };
      sections.set(id, section);
    }

    section.entries.push(entry);
  }

  const rank = (section: MenuSection): number => {
    if (section.id === UNCATEGORISED) return Number.MAX_SAFE_INTEGER;
    const index = CATEGORY_ORDER.indexOf(section.name);
    return index === -1 ? CATEGORY_ORDER.length : index;
  };

  return [...sections.values()].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)
  );
}
