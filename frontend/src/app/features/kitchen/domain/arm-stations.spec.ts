import { HOUSE_MENU, JAR_BIN, STATION_BINS, armRoles, ingredientKey, isSlicedCheese, planStations, sauceKind, stockedStations } from './arm-stations';
import type { PizzaComponentView } from './kitchen-schedule';

const c = (id: string, name: string, typeCode: string): PizzaComponentView => ({ id, name, typeCode });
const DOUGH = c('dough', 'Massa tradicional', 'BASE_DOUGH');
const TOMATO = c('sauce-tomato', 'Molho de tomate', 'BASE_SAUCE');
const CREAM = c('sauce-cream', 'Molho branco de natas', 'BASE_SAUCE');
const PESTO = c('sauce-pesto', 'Pesto de manjericão', 'BASE_SAUCE');
const MOZZARELLA = c('mozzarella', 'Mozzarella', 'CHEESE');
const VEGAN = c('vegan', 'Queijo vegan', 'CHEESE');
const topping = (id: string) => c(id, id, 'TOPPING');

describe('VIS08 arm stations', () => {
  it('gives six arms three sauces, one cheese and two topping arms, in that order along the belt', () => {
    expect(armRoles(6).map(role => role.tool)).toEqual(['sauce', 'sauce', 'sauce', 'cheese', 'gripper', 'gripper']);
    expect(armRoles(6).map(role => role.lane)).toEqual([0, 1, 2, 0, 0, 1]);
  });

  it('shares the work when there are fewer arms, and keeps three sauce arms at most', () => {
    expect(armRoles(0)).toEqual([]);
    expect(armRoles(1).map(role => role.tool)).toEqual(['sauce']);
    expect(armRoles(2).map(role => role.tool)).toEqual(['sauce', 'cheese']);
    expect(armRoles(3).map(role => role.tool)).toEqual(['sauce', 'cheese', 'gripper']);
    expect(armRoles(4).map(role => role.tool)).toEqual(['sauce', 'cheese', 'gripper', 'gripper']);
    expect(armRoles(5).map(role => role.tool)).toEqual(['sauce', 'sauce', 'cheese', 'gripper', 'gripper']);
    expect(armRoles(8).map(role => role.tool))
      .toEqual(['sauce', 'sauce', 'sauce', 'cheese', 'gripper', 'gripper', 'gripper', 'gripper']);
  });

  it('gives the last topping arm the oregano shaker jar, in place of its last bin, with six arms', () => {
    const roles = armRoles(6);
    expect(roles.map(role => role.tool)).toEqual(['sauce', 'sauce', 'sauce', 'cheese', 'gripper', 'gripper']);
    expect(roles.map(role => !!role.jar)).toEqual([false, false, false, false, false, true]);
    const oregano = c('oregano', 'Orégãos', 'TOPPING');
    const plan = planStations(6, [[DOUGH, TOMATO, MOZZARELLA, oregano, topping('Pepperoni'), topping('Cogumelos')]]);
    expect(plan.route(oregano)).toEqual({ arm: 5, bin: JAR_BIN });
    expect(plan.route(c('oregano-en', 'Dried oregano', 'TOPPING'))).toEqual({ arm: 5, bin: JAR_BIN });
    expect(plan.herbs[5]).toHaveLength(1);
    // The jar arm keeps toppings in its other bins.
    expect(plan.stock[5].length).toBeGreaterThan(0);
    expect(plan.stock[5].length).toBeLessThanOrEqual(JAR_BIN);
    // Without a topping arm the oregano is put on like any topping.
    expect(planStations(2, [[DOUGH, oregano]]).route(oregano)).toEqual({ arm: 1, bin: 0 });
  });

  it('lays the slices of buffalo mozzarella with a topping arm, and grates the other cheeses', () => {
    const buffalo = c('buffalo', 'Mozzarella de búfala', 'CHEESE');
    const plan = planStations(6, [[DOUGH, TOMATO, buffalo, MOZZARELLA]]);
    expect(plan.route(buffalo).arm).toBeGreaterThanOrEqual(4);
    expect(plan.route(MOZZARELLA).arm).toBe(3);
    expect(isSlicedCheese(buffalo)).toBe(true);
    expect(isSlicedCheese(MOZZARELLA)).toBe(false);
  });

  it('recognises the three sauces of the tanks in English and Portuguese', () => {
    expect(sauceKind(c('s', 'Molho de tomate', 'BASE_SAUCE'))).toBe('tomato');
    expect(sauceKind(c('s', 'Tomato sauce', 'BASE_SAUCE'))).toBe('tomato');
    expect(sauceKind(c('s', 'Molho branco de natas', 'BASE_SAUCE'))).toBe('white');
    expect(sauceKind(c('s', 'White cream sauce', 'BASE_SAUCE'))).toBe('white');
    expect(sauceKind(c('s', 'Pesto de manjericão', 'BASE_SAUCE'))).toBe('pesto');
    expect(sauceKind(c('s', 'Barbecue', 'BASE_SAUCE'))).toBeNull();
  });

  it('puts each sauce in its own tank, so sauces never mix', () => {
    const plan = planStations(6, [[DOUGH, CREAM, MOZZARELLA], [DOUGH, TOMATO, MOZZARELLA], [DOUGH, PESTO, VEGAN]]);

    expect(plan.route(TOMATO)).toEqual({ arm: 0, bin: 0 });
    expect(plan.route(CREAM)).toEqual({ arm: 1, bin: 0 });
    expect(plan.route(PESTO)).toEqual({ arm: 2, bin: 0 });
    expect(plan.stock.slice(0, 3)).toEqual([['sauce-tomato'], ['sauce-white-cream'], ['sauce-basil-pesto']]);
  });

  it('keeps the cheeses in the bins of the cheese arm and gives the crust to the dispenser', () => {
    const plan = planStations(6, [[DOUGH, TOMATO, MOZZARELLA], [DOUGH, TOMATO, VEGAN]]);

    expect(plan.route(MOZZARELLA)).toEqual({ arm: 3, bin: 0 });
    expect(plan.route(VEGAN)).toEqual({ arm: 3, bin: 1 });
    expect(plan.route(DOUGH)).toEqual({ arm: null, bin: 0 });
  });

  it('spreads the toppings so both topping arms have about as much work, the same topping always from the same bin', () => {
    const recipes = [
      [DOUGH, TOMATO, MOZZARELLA, topping('pepperoni')],
      [DOUGH, TOMATO, MOZZARELLA, topping('pepperoni'), topping('olives')],
      [DOUGH, TOMATO, MOZZARELLA, topping('pepperoni'), topping('ham'), topping('pineapple')],
      [DOUGH, TOMATO, MOZZARELLA, topping('mushrooms'), topping('olives')],
    ];
    const plan = planStations(6, recipes);

    // pepperoni (3 uses) on one arm; olives (2), ham, mushrooms, pineapple on the other side as needed.
    const uses = (arm: number) => recipes.flat().filter(item => plan.route(item).arm === arm).length;
    expect(plan.route(topping('pepperoni')).arm).toBe(4);
    expect(Math.abs(uses(4) - uses(5))).toBeLessThanOrEqual(1);

    for (const arm of [4, 5]) {
      plan.stock[arm].forEach((key, bin) => expect(plan.route(topping(key))).toEqual({ arm, bin }));
    }
    expect(plan.route(topping('pepperoni'))).toEqual(plan.route(topping('pepperoni')));
  });

  it('routes an ingredient the plan did not list to a stable arm of the right kind', () => {
    const plan = planStations(6, [[DOUGH, TOMATO, MOZZARELLA]]);
    const extra = topping('anchovies');

    expect([4, 5]).toContain(plan.route(extra).arm);
    expect(plan.route(extra)).toEqual(plan.route(extra));
    expect(plan.route(c('bbq', 'Barbecue', 'BASE_SAUCE')).arm).toBeLessThan(3);
  });

  it('has no arm for anything in a kitchen without arms', () => {
    const plan = planStations(0, [[DOUGH, TOMATO, MOZZARELLA, topping('ham')]]);

    expect(plan.route(TOMATO).arm).toBeNull();
    expect(plan.route(topping('ham')).arm).toBeNull();
    expect(plan.stock).toEqual([]);
  });

  it('identifies an ingredient by its photo, so one ingredient under two names is one bin', () => {
    expect(ingredientKey(TOMATO)).toBe('sauce-tomato');
    expect(ingredientKey(c('p-1', 'Rúcula', 'TOPPING'))).toBe('topping-rocket');
    expect(ingredientKey(c('p-2', 'Rocket', 'TOPPING'))).toBe('topping-rocket');
    // Without a photo: by product id, or by name.
    expect(ingredientKey(c('p-3', 'Trufa', 'TOPPING'))).toBe('p-3');
    expect(ingredientKey(c('', ' Trufa ', 'TOPPING'))).toBe('trufa');
  });

  it('stocks every ingredient of the house menu, the plan\'s first, within the bins of each arm', () => {
    const basil = c('p-9', 'Manjericão fresco', 'TOPPING');
    const plan = stockedStations(6, [[DOUGH, TOMATO, MOZZARELLA, basil]]);

    const stocked = [...plan.stock.flat(), ...plan.herbs.flat()];
    // The doughs come from the dispenser, not from a station.
    for (const item of HOUSE_MENU.filter(item => item.typeCode !== 'BASE_DOUGH')) {
      expect(stocked, item.name).toContain(ingredientKey(item));
    }
    expect(new Set(stocked).size).toBe(stocked.length);
    expect(plan.stock[4].length).toBeLessThanOrEqual(STATION_BINS.gripper);
    // The shaker jar stands in place of the last bin of the last arm.
    expect(plan.stock[5].length).toBeLessThanOrEqual(JAR_BIN);
    expect(plan.stock[3].length).toBeLessThanOrEqual(STATION_BINS.cheese);
    expect(plan.stock[3]).toContain(ingredientKey(c('parm', 'Parmesan', 'TOPPING')));
    // The basil of the plan is the basil of the menu, in the first bins.
    expect(plan.route(basil).bin).toBe(0);
    expect(plan.components.get('topping-fresh-basil')?.name).toBe('Manjericão fresco');
  });
});
