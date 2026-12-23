const { describe, test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Product = require('../../../src/domain/product/Product');
const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const PizzaComponentType = require('../../../src/domain/pizzaComponentType/PizzaComponentType');
const Allergen = require('../../../src/domain/allergen/Allergen');
const NotFoundError = require('../../../src/application/errors/NotFoundError');

const ProductModel = require('../../../src/infrastructure/database/models/ProductModel');
const PizzaSizeModel = require('../../../src/infrastructure/database/models/PizzaSizeModel');
const PizzaComponentTypeModel = require(
    '../../../src/infrastructure/database/models/PizzaComponentTypeModel'
);
const ProductCategoryModel = require(
    '../../../src/infrastructure/database/models/ProductCategoryModel'
);
const AllergenModel = require('../../../src/infrastructure/database/models/AllergenModel');

const MongoProductRepository = require(
    '../../../src/infrastructure/database/repositories/MongoProductRepository'
);
const MongoPizzaSizeRepository = require(
    '../../../src/infrastructure/database/repositories/MongoPizzaSizeRepository'
);
const MongoPizzaComponentTypeRepository = require(
    '../../../src/infrastructure/database/repositories/MongoPizzaComponentTypeRepository'
);
const MongoProductCategoryRepository = require(
    '../../../src/infrastructure/database/repositories/MongoProductCategoryRepository'
);
const MongoAllergenRepository = require(
    '../../../src/infrastructure/database/repositories/MongoAllergenRepository'
);

const GetDefaultPizzaConfigurationService = require(
    '../../../src/application/predefinedPizza/GetDefaultPizzaConfigurationService'
);
const GetAvailablePizzaSizesService = require(
    '../../../src/application/predefinedPizza/GetAvailablePizzaSizesService'
);
const CatalogueEntryAssembler = require(
    '../../../src/application/catalogue/CatalogueEntryAssembler'
);
const ListCatalogueProductsService = require(
    '../../../src/application/catalogue/ListCatalogueProductsService'
);
const GetCatalogueProductService = require(
    '../../../src/application/catalogue/GetCatalogueProductService'
);

describe('BCK11 - Catalogue Integration', () => {
    let mongoServer;
    let repositories;
    let listService;
    let getService;
    let data;

    before(async () => {
        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });

        repositories = {
            product: new MongoProductRepository(),
            pizzaSize: new MongoPizzaSizeRepository(),
            componentType: new MongoPizzaComponentTypeRepository(),
            category: new MongoProductCategoryRepository(),
            allergen: new MongoAllergenRepository()
        };

        const assembler = new CatalogueEntryAssembler({
            productRepository: repositories.product,
            productCategoryRepository: repositories.category,
            allergenRepository: repositories.allergen,
            pizzaSizeRepository: repositories.pizzaSize,
            pizzaComponentTypeRepository: repositories.componentType,
            getDefaultPizzaConfigurationService:
                new GetDefaultPizzaConfigurationService(
                    repositories.product,
                    repositories.componentType
                ),
            getAvailablePizzaSizesService:
                new GetAvailablePizzaSizesService(
                    repositories.product,
                    repositories.pizzaSize
                )
        });

        listService = new ListCatalogueProductsService(repositories.product, assembler);
        getService = new GetCatalogueProductService(repositories.product, assembler);
    }, { timeout: 120000 });

    beforeEach(async () => {
        await Promise.all([
            ProductModel.deleteMany({}),
            PizzaSizeModel.deleteMany({}),
            PizzaComponentTypeModel.deleteMany({}),
            ProductCategoryModel.deleteMany({}),
            AllergenModel.deleteMany({})
        ]);

        const pizzas = await repositories.category.create({ code: 'PIZZAS', name: 'Pizzas', description: '' });
        const beverages = await repositories.category.create({ code: 'BEVERAGES', name: 'Beverages', description: '' });
        const ingredients = await repositories.category.create({ code: 'INGREDIENTS', name: 'Ingredients', description: '' });

        const gluten = await repositories.allergen.create(Allergen.create({ name: 'Glúten' }));
        const milk = await repositories.allergen.create(Allergen.create({ name: 'Leite' }));

        const dough = await repositories.componentType.save(PizzaComponentType.create({
            name: 'Base Dough', assemblyOrder: 1, minComponents: 1, maxComponents: 1
        }));
        const cheese = await repositories.componentType.save(PizzaComponentType.create({
            name: 'Cheese', assemblyOrder: 3, minComponents: 0, maxComponents: 1
        }));

        const small = await repositories.pizzaSize.create(PizzaSize.create({ name: 'Small' }));
        const large = await repositories.pizzaSize.create(PizzaSize.create({ name: 'Large' }));

        data = {
            doughId: randomUUID(),
            mozzarellaId: randomUUID(),
            pizzaId: randomUUID(),
            colaId: randomUUID(),
            inactiveId: randomUUID(),
            small,
            large
        };

        await repositories.product.create(new Product({
            id: data.doughId,
            name: 'Traditional Dough',
            description: 'Wheat dough',
            categoryCode: ingredients.code,
            allergenCodes: [gluten.code],
            pizzaComponentTypeCode: dough.code,
            componentSizeConfigurations: [
                { pizzaSizeCode: small.code, price: 1.5 },
                { pizzaSizeCode: large.code, price: 2.5 }
            ]
        }));

        await repositories.product.create(new Product({
            id: data.mozzarellaId,
            name: 'Mozzarella',
            description: 'Mozzarella cheese',
            categoryCode: ingredients.code,
            allergenCodes: [milk.code],
            pizzaComponentTypeCode: cheese.code,
            stockInformation: { stockUnits: 10 },
            componentSizeConfigurations: [
                { pizzaSizeCode: small.code, price: 1.2, stockUnitsConsumed: 1 }
            ]
        }));

        await repositories.product.create(new Product({
            id: data.pizzaId,
            name: 'Margherita',
            description: 'Dough and mozzarella',
            categoryCode: pizzas.code,
            isSellable: true,
            defaultPizzaConfiguration: {
                components: [data.mozzarellaId, data.doughId]
            }
        }));

        await repositories.product.create(new Product({
            id: data.colaId,
            name: 'Cola',
            description: 'Soft drink, 330 ml',
            categoryCode: beverages.code,
            isSellable: true,
            sellingInformation: { price: 2 }
        }));

        await repositories.product.create(new Product({
            id: data.inactiveId,
            name: 'Discontinued Juice',
            description: 'No longer sold',
            categoryCode: beverages.code,
            isSellable: true,
            sellingInformation: { price: 1.5 },
            active: false
        }));
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    }, { timeout: 30000 });

    test('lists only the active sellable products', async () => {
        const products = await listService.execute();

        assert.deepStrictEqual(
            products.map(product => product.name),
            ['Cola', 'Margherita']
        );
    });

    test('filters the catalogue by name', async () => {
        const products = await listService.execute({ name: 'marg' });

        assert.deepStrictEqual(products.map(product => product.name), ['Margherita']);
    });

    test('shows the price, category and allergens of a product', async () => {
        const cola = await getService.execute(data.colaId);

        assert.strictEqual(cola.price, 2);
        assert.strictEqual(cola.category.name, 'Beverages');
        assert.deepStrictEqual(cola.allergens, []);
    });

    test('shows the default configuration of a predefined pizza by assembly order', async () => {
        const pizza = await getService.execute(data.pizzaId);

        assert.deepStrictEqual(
            pizza.defaultConfiguration.map(component => component.pizzaComponentType),
            ['Base Dough', 'Cheese']
        );
    });

    test('shows the available sizes of a predefined pizza with their prices', async () => {
        const pizza = await getService.execute(data.pizzaId);

        // Large is not available: mozzarella has no configuration for it.
        assert.deepStrictEqual(pizza.availableSizes, [
            { code: data.small.code, name: 'Small', price: 2.7 }
        ]);
    });

    test('shows a predefined pizza as partially available', async () => {
        const pizza = await getService.execute(data.pizzaId);

        assert.strictEqual(pizza.availability, 'PARTIALLY_AVAILABLE');
        assert.deepStrictEqual(pizza.unavailableSizes, [
            { code: data.large.code, name: 'Large' }
        ]);
    });

    test('keeps a predefined pizza without enough stock as unavailable', async () => {
        await repositories.product.adjustStock(data.mozzarellaId, -10);

        const pizza = await getService.execute(data.pizzaId);

        assert.strictEqual(pizza.name, 'Margherita');
        assert.strictEqual(pizza.availability, 'UNAVAILABLE');
        assert.deepStrictEqual(pizza.availableSizes, []);
    });

    test('derives the allergens of a predefined pizza from its components', async () => {
        const pizza = await getService.execute(data.pizzaId);

        assert.deepStrictEqual(
            pizza.allergens.map(allergen => allergen.name),
            ['Glúten', 'Leite']
        );
    });

    test('reflects component price changes immediately', async () => {
        const mozzarella = await repositories.product.findById(data.mozzarellaId);
        mozzarella.configureComponentSize({
            pizzaSizeCode: data.small.code,
            price: 1.5,
            stockUnitsConsumed: 1
        });
        await repositories.product.update(mozzarella);

        const pizza = await getService.execute(data.pizzaId);

        assert.strictEqual(pizza.availableSizes[0].price, 3);
    });

    test('does not expose inactive products', async () => {
        await assert.rejects(getService.execute(data.inactiveId), NotFoundError);
    });

    test('does not expose products that are not sellable', async () => {
        await assert.rejects(getService.execute(data.doughId), NotFoundError);
    });
});