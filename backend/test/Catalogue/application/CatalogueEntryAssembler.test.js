const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const {
    SIZES,
    makeComponents,
    makePredefinedPizza,
    makeBeverage,
    makeAssembler
} = require('../fixtures');

describe('BCK11 - CatalogueEntryAssembler', () => {
    test('assembles a product sold at a fixed price', async () => {
        const beverage = makeBeverage();
        const assembler = makeAssembler([beverage]);

        const entry = await assembler.assemble(beverage);

        assert.deepStrictEqual(entry, {
            id: 'cola',
            name: 'Cola',
            description: 'Soft drink, 330 ml',
            category: { code: 'category-beverages', name: 'Beverages' },
            isPredefinedPizza: false,
            imageUrl: null,
            thumbnailUrl: null,
            price: 2,
            allergens: []
        });
    });

    test('includes the allergens of a product sorted by name', async () => {
        const beverage = makeBeverage({
            allergenCodes: ['MILK', 'GLUTEN']
        });
        const assembler = makeAssembler([beverage]);

        const entry = await assembler.assemble(beverage);

        assert.deepStrictEqual(
            entry.allergens.map(allergen => allergen.name),
            ['Glúten', 'Leite']
        );
    });

    test('assembles a predefined pizza with its default configuration', async () => {
        const pizza = makePredefinedPizza();
        const assembler = makeAssembler([pizza, ...makeComponents()]);

        const entry = await assembler.assemble(pizza);

        assert.strictEqual(entry.isPredefinedPizza, true);
        assert.strictEqual(entry.price, null);
        assert.deepStrictEqual(entry.category, {
            code: 'category-pizzas',
            name: 'Pizzas'
        });
        assert.deepStrictEqual(entry.defaultConfiguration, [
            { productId: 'dough', name: 'Base Dough', pizzaComponentType: 'Base Dough' },
            { productId: 'tomato', name: 'Tomato Sauce', pizzaComponentType: 'Base Sauce' },
            { productId: 'mozzarella', name: 'Mozzarella', pizzaComponentType: 'Cheese' }
        ]);
    });

    test('lists only the available sizes with the derived price', async () => {
        const pizza = makePredefinedPizza();
        const assembler = makeAssembler([pizza, ...makeComponents()]);

        const entry = await assembler.assemble(pizza);

        // Large is unavailable: mozzarella has 1 stock unit and needs 2.
        assert.deepStrictEqual(entry.availableSizes, [
            { code: SIZES.small.code, name: 'Small', price: 3.5 }
        ]);
    });

    test('shows a pizza available in some sizes as partially available', async () => {
        const pizza = makePredefinedPizza();
        const assembler = makeAssembler([pizza, ...makeComponents()]);

        const entry = await assembler.assemble(pizza);

        assert.strictEqual(entry.availability, 'PARTIALLY_AVAILABLE');
        assert.deepStrictEqual(entry.unavailableSizes, [
            { code: SIZES.large.code, name: 'Large' }
        ]);
    });

    test('shows a pizza available in every size as available', async () => {
        const pizza = makePredefinedPizza();
        const components = makeComponents();

        components.find(component => component.id === 'mozzarella')
            .update({ stockInformation: { stockUnits: 2 } });

        const assembler = makeAssembler([pizza, ...components]);

        const entry = await assembler.assemble(pizza);

        assert.strictEqual(entry.availability, 'AVAILABLE');
        assert.deepStrictEqual(entry.unavailableSizes, []);
        assert.deepStrictEqual(entry.availableSizes, [
            { code: SIZES.small.code, name: 'Small', price: 3.5 },
            { code: SIZES.large.code, name: 'Large', price: 5.5 }
        ]);
    });

    test('derives the allergens of a pizza from its components', async () => {
        const pizza = makePredefinedPizza();
        const assembler = makeAssembler([pizza, ...makeComponents()]);

        const entry = await assembler.assemble(pizza);

        assert.deepStrictEqual(entry.allergens, [
            { code: 'GLUTEN', name: 'Glúten', euCode: 'gluten' },
            { code: 'MILK', name: 'Leite', euCode: 'milk' }
        ]);
    });

    test('keeps an unavailable pizza with no available sizes', async () => {
        const pizza = makePredefinedPizza();
        const components = makeComponents();

        // An inactive component makes the pizza unavailable in every size, but the pizza remains in the catalogue.
        components.find(component => component.id === 'dough').deactivate();

        const assembler = makeAssembler([pizza, ...components]);

        const entry = await assembler.assemble(pizza);

        assert.strictEqual(entry.name, 'Margherita');
        assert.strictEqual(entry.availability, 'UNAVAILABLE');
        assert.deepStrictEqual(entry.availableSizes, []);
        assert.deepStrictEqual(entry.unavailableSizes, [
            { code: SIZES.small.code, name: 'Small' },
            { code: SIZES.large.code, name: 'Large' }
        ]);
    });

    test('returns a null category when the category does not exist', async () => {
        const beverage = makeBeverage({ categoryCode: 'category-unknown' });
        const assembler = makeAssembler([beverage]);

        const entry = await assembler.assemble(beverage);

        assert.strictEqual(entry.category, null);
    });

    test('the number of queries does not grow with the number of products', async () => {
        const pizzas = ['a', 'b', 'c'].map(id => makePredefinedPizza({ id }));
        const beverages = ['cola', 'water'].map(id => makeBeverage({ id }));
        const products = [...pizzas, ...beverages];

        const countQueries = async list => {
            const assembler = makeAssembler([...products, ...makeComponents()]);
            let queries = 0;

            for (const name of Object.keys(assembler).filter(key => key.endsWith('Repository'))) {
                assembler[name] = new Proxy(assembler[name], {
                    get: (target, key) => (...args) => {
                        queries += 1;
                        return target[key](...args);
                    }
                });
            }

            const entries = await assembler.assembleAll(list);
            assert.deepStrictEqual(entries.map(entry => entry.id), list.map(product => product.id));

            return queries;
        };

        assert.strictEqual(await countQueries(products), await countQueries([pizzas[0]]));
        assert.strictEqual(await countQueries([]), 0);
    });
});