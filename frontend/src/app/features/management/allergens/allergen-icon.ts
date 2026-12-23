import type { IconName } from '../../../shared/ui/icon/icon';

// Allergens are reference data maintained by the Manager, so they carry no
// icon of their own: the icon is chosen from the name (Portuguese or English).
// Order matters: "peanut" must be matched before the generic "nut".
const ICON_KEYWORDS: readonly [IconName, readonly string[]][] = [
  ['egg', ['egg', 'ovo']],
  ['wheat', ['gluten', 'wheat', 'trigo', 'cereal']],
  ['milk', ['milk', 'leite', 'lactose', 'dairy', 'lacti']],
  ['peanut', ['peanut', 'amendoim']],
  ['soy', ['soy', 'soja']],
  ['fish', ['fish', 'peixe']],
  ['mollusc', ['mollus', 'molusc']],
  ['shrimp', ['crustac', 'shellfish', 'shrimp', 'marisco']],
  ['sesame', ['sesame', 'sesamo']],
  ['celery', ['celery', 'aipo']],
  ['mustard', ['mustard', 'mostarda']],
  ['lupin', ['lupin', 'tremoc', 'lupino']],
  ['sulphites', ['sulphit', 'sulfit', 'sulphur', 'enxofre']],
  ['nut', ['nut', 'noz', 'nozes', 'casca rija', 'amendoa', 'almond']]
];

export function allergenIcon(name: string): IconName {
  const normalized = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

  const match = ICON_KEYWORDS.find(([, keywords]) =>
    keywords.some(keyword => normalized.includes(keyword))
  );

  return match ? match[0] : 'alert';
}
