// VIS08: what each robotic arm of the assembly line does, and where it takes its ingredients from.

import { layerOf, visualOf } from '../../../shared/pizza-visual/ingredient-visuals';
import type { PizzaComponentView } from './kitchen-schedule';

export type ArmTool = 'sauce' | 'cheese' | 'gripper';

export interface ArmRole {
  tool: ArmTool;
  // Index among the arms with the same tool.
  lane: number;
  // The arm keeps the herb shaker jar (the last topping arm).
  jar?: boolean;
}

// Bins on the station of each kind of arm (a sauce arm has one tank).
export const STATION_BINS: Record<ArmTool, number> = { sauce: 1, cheese: 3, gripper: 12 };
// On the arm with the shaker jar, the jar stands where its last bin would be.
export const JAR_BIN = STATION_BINS.gripper - 1;

// Which ingredient a component is, in English or Portuguese, is known by its
// photo (see ingredient-visuals): one list of names for the pizza and the arms.
const photoOf = (component: PizzaComponentView) => visualOf(component).photo;

// Dried herbs are sprinkled from a shaker jar, not pinched.
export function isSprinkled(component: PizzaComponentView): boolean {
  return photoOf(component) === 'topping-dried-oregano';
}

// Hard cheeses put on as a topping but grated (Parmesan): the cheese arm
// grates them, when it has a free bin.
export function isGratedTopping(component: PizzaComponentView): boolean {
  return photoOf(component) === 'topping-parmesan';
}

// Cheeses put on in slices (fresh mozzarella balls), not grated.
export function isSlicedCheese(component: PizzaComponentView): boolean {
  return photoOf(component) === 'cheese-buffalo-mozzarella';
}

const item = (id: string, name: string, typeCode: string): PizzaComponentView => ({ id: `house-${id}`, name, typeCode });

// Every ingredient of the house catalogue (the products the pizzas are made of), so the stations
// hold what any pizza needs, not only the pizzas of the plan being played.
export const HOUSE_MENU: PizzaComponentView[] = [
  item('dough-traditional', 'Massa tradicional', 'BASE_DOUGH'),
  item('dough-wholemeal', 'Massa integral', 'BASE_DOUGH'),
  item('sauce-tomato', 'Molho de tomate', 'BASE_SAUCE'),
  item('sauce-cream', 'Molho branco de natas', 'BASE_SAUCE'),
  item('sauce-pesto', 'Pesto de manjericão', 'BASE_SAUCE'),
  item('cheese-mozzarella', 'Mozzarella', 'CHEESE'),
  item('cheese-buffalo', 'Mozzarella de búfala', 'CHEESE'),
  item('cheese-vegan', 'Queijo vegano', 'CHEESE'),
  ...([
    ['ham', 'Fiambre'], ['pepperoni', 'Pepperoni'], ['bacon', 'Bacon'], ['prosciutto', 'Presunto'],
    ['tuna', 'Atum'], ['anchovies', 'Anchovas'], ['prawns', 'Camarão'], ['mussels', 'Mexilhão'],
    ['squid', 'Lulas'], ['mushrooms', 'Cogumelos'], ['olives', 'Azeitonas pretas'], ['onion', 'Cebola roxa'],
    ['peppers', 'Pimentos verdes'], ['cherry-tomatoes', 'Tomate cereja'], ['pineapple', 'Ananás'],
    ['corn', 'Milho'], ['jalapenos', 'Jalapeños'], ['rocket', 'Rúcula'], ['basil', 'Manjericão fresco'],
    ['walnuts', 'Nozes'], ['parmesan', 'Parmesão'], ['gorgonzola', 'Gorgonzola'], ['goat-cheese', 'Queijo de cabra'],
    ['oregano', 'Orégãos'],
  ] as const).map(([id, name]) => item(id, name, 'TOPPING')),
];

// One ingredient of the house catalogue, by its id without the prefix.
export function houseItem(id: string): PizzaComponentView {
  const found = HOUSE_MENU.find(component => component.id === `house-${id}`);
  if (!found) {
    throw new Error(`Unknown house ingredient: ${id}`);
  }
  return found;
}

// The sauce of each sauce lane, in order: one tank each.
export const SAUCE_LANES = ['tomato', 'white', 'pesto'] as const;
export type SauceKind = typeof SAUCE_LANES[number];

export function armRoles(armCount: number): ArmRole[] {
  if (armCount <= 0) {
    return [];
  }
  if (armCount === 1) {
    return [{ tool: 'sauce', lane: 0 }];
  }
  if (armCount === 2) {
    return [{ tool: 'sauce', lane: 0 }, { tool: 'cheese', lane: 0 }];
  }
  const sauces = Math.min(SAUCE_LANES.length, Math.max(1, armCount - 3));
  const roles: ArmRole[] = [];
  for (let lane = 0; lane < sauces; lane++) {
    roles.push({ tool: 'sauce', lane });
  }
  roles.push({ tool: 'cheese', lane: 0 });
  for (let lane = 0; roles.length < armCount; lane++) {
    roles.push({ tool: 'gripper', lane });
  }
  roles[roles.length - 1].jar = true;
  return roles;
}

// The house sauce of a sauce lane (its tank before any plan is played).
export function houseSauce(lane: number): PizzaComponentView {
  const kind = SAUCE_LANES[lane] ?? SAUCE_LANES[0];
  return HOUSE_MENU.find(component => sauceKind(component) === kind) ?? HOUSE_MENU[0];
}

// Which tank a sauce goes in; null for any other sauce.
export function sauceKind(component: PizzaComponentView): SauceKind | null {
  switch (photoOf(component)) {
    case 'sauce-tomato': return 'tomato';
    case 'sauce-white-cream': return 'white';
    case 'sauce-basil-pesto': return 'pesto';
    default: return null;
  }
}

// The same ingredient under another name or id (the plan's products in
// Portuguese, the house menu in English) is one bin: it is known by its photo.
export function ingredientKey(component: PizzaComponentView): string {
  const photo = visualOf(component).photo;
  return photo ?? (component.id || component.name.trim().toLowerCase());
}

// The stations for a plan: its ingredients first, then the rest of the menu.
export function stockedStations(armCount: number, recipes: PizzaComponentView[][]): StationPlan {
  return planStations(armCount, [...recipes, HOUSE_MENU]);
}

export interface StationRoute {
  // null: the dispenser (dough), or no arm in the kitchen.
  arm: number | null;
  // Bin of the arm's station (0 for a sauce tank).
  bin: number;
}

export interface StationPlan {
  readonly roles: ArmRole[];
  // The ingredients kept at each arm's station, one per bin (a sauce tank
  // lists the sauces it doses). Keys from ingredientKey.
  readonly stock: string[][];
  // The herbs in the shaker jar of each arm (empty without a jar).
  readonly herbs: string[][];
  // The components behind each key, to draw their bins.
  readonly components: ReadonlyMap<string, PizzaComponentView>;
  route(component: PizzaComponentView): StationRoute;
}

// Plans the stations for the pizzas of a plan (all their components).
export function planStations(armCount: number, recipes: PizzaComponentView[][]): StationPlan {
  const roles = armRoles(armCount);
  const armsWith = (tool: ArmTool) => roles.flatMap((role, arm) => (role.tool === tool ? [arm] : []));
  const sauceArms = armsWith('sauce');
  const cheeseArms = armsWith('cheese');
  const gripperArms = armsWith('gripper');
  const jarArm = roles.findIndex(role => role.jar && role.tool === 'gripper');
  const shakerArm = jarArm >= 0 ? jarArm : null;
  const last = armCount - 1;
  // Kitchens without a dedicated arm give the work to the last one.
  const cheeseArm = cheeseArms[0] ?? last;
  const toppingArms = gripperArms.length > 0 ? gripperArms : [last];
  const sliced = (component: PizzaComponentView) => gripperArms.length > 0 && isSlicedCheese(component);

  const stock: string[][] = roles.map(() => []);
  const herbs: string[][] = roles.map(() => []);
  const components = new Map<string, PizzaComponentView>();
  const arms = new Map<string, number>();
  const uses = new Map<string, number>();
  let otherSauces = 0;

  const all = recipes.flat();
  for (const component of all) {
    const key = ingredientKey(component);
    uses.set(key, (uses.get(key) ?? 0) + 1);
    if (!components.has(key)) {
      components.set(key, component);
    }
  }

  const keep = (key: string, arm: number) => {
    arms.set(key, arm);
    stock[arm]?.push(key);
  };

  if (armCount > 0) {
    // Sauces: the known ones in their own tank, any other one after them.
    for (const [key, component] of components) {
      if (layerOf(component.typeCode) !== 'sauce') {
        continue;
      }
      const kind = sauceKind(component);
      const lane = kind ? SAUCE_LANES.indexOf(kind) : SAUCE_LANES.length + otherSauces++;
      keep(key, sauceArms[lane % sauceArms.length] ?? 0);
    }

    // Grated cheeses to the cheese arm; sliced ones to the topping arms (when
    // there are any).
    for (const [key, component] of components) {
      if (layerOf(component.typeCode) === 'cheese' && !sliced(component)) {
        keep(key, cheeseArm);
      }
    }
    if (cheeseArms.length > 0) {
      for (const [key, component] of components) {
        if (isGratedTopping(component) && stock[cheeseArm].length < STATION_BINS.cheese) {
          keep(key, cheeseArm);
        }
      }
    }

    // Toppings: the most used first, each to the topping arm with the least
    // work so far (ties: the first arm).
    const load = new Map<number, number>(toppingArms.map(arm => [arm, 0]));
    if (shakerArm !== null) {
      for (const [key, component] of components) {
        if (isSprinkled(component)) {
          arms.set(key, shakerArm);
          herbs[shakerArm].push(key);
        }
      }
    }
    const toppings = [...components.entries()]
      .filter(([key, component]) => (layerOf(component.typeCode) === 'topping' || sliced(component)) && !arms.has(key))
      .map(([key]) => key)
      .sort((a, b) => (uses.get(b) ?? 0) - (uses.get(a) ?? 0) || a.localeCompare(b));
    for (const key of toppings) {
      // Among the arms with a free bin, if any.
      const free = toppingArms.filter(candidate =>
        (stock[candidate]?.length ?? 0) < STATION_BINS.gripper - (candidate === shakerArm ? 1 : 0));
      const choices = free.length > 0 ? free : toppingArms;
      const arm = choices.reduce((best, candidate) =>
        (load.get(candidate) ?? 0) < (load.get(best) ?? 0) ? candidate : best, choices[0]);
      load.set(arm, (load.get(arm) ?? 0) + (uses.get(key) ?? 0));
      keep(key, arm);
    }
  }

  return {
    roles,
    stock,
    herbs,
    components,
    route(component: PizzaComponentView): StationRoute {
      const layer = layerOf(component.typeCode);
      if (layer === 'dough' || armCount <= 0) {
        return { arm: null, bin: 0 };
      }
      const key = ingredientKey(component);
      const known = arms.get(key);
      if (known !== undefined && herbs[known]?.includes(key)) {
        return { arm: known, bin: JAR_BIN };
      }
      if (known !== undefined) {
        return { arm: known, bin: layer === 'sauce' ? 0 : Math.max(0, stock[known].indexOf(key)) };
      }
      // Not in the plan (should not happen): a stable arm of the right kind.
      const hash = [...key].reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 7);
      if (layer === 'sauce') {
        const kind = sauceKind(component);
        return { arm: sauceArms[(kind ? SAUCE_LANES.indexOf(kind) : hash) % sauceArms.length] ?? 0, bin: 0 };
      }
      if (layer === 'cheese' && !sliced(component)) {
        return { arm: cheeseArm, bin: 0 };
      }
      if (shakerArm !== null && isSprinkled(component)) {
        return { arm: shakerArm, bin: JAR_BIN };
      }
      return { arm: toppingArms[hash % toppingArms.length], bin: 0 };
    },
  };
}
