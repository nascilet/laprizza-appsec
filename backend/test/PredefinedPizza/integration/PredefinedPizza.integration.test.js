const { describe, test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Product = require('../../../src/domain/product/Product');
const PizzaSize = require('../../../src/domain/pizzaSize/PizzaSize');
const PizzaComponentType = require('../../../src/domain/pizzaComponentType/PizzaComponentType');
const ValidationError = require('../../../src/application/errors/ValidationError');
const ConflictError = require('../../../src/application/errors/ConflictError');

const ProductModel = require('../../../src/infrastructure/database/models/ProductModel');
const PizzaSizeModel = require('../../../src/infrastructure/database/models/PizzaSizeModel');
const PizzaComponentTypeModel = require(
    '../../../src/infrastructure/database/models/PizzaComponentTypeModel'
);
const MongoProductRepository = require(
    '../../../src/infrastructure/database/repositories/MongoProductRepository'
);
const MongoPizzaSizeRepository = require(
    '../../../src/infrastructure/database/repositories/MongoPizzaSizeRepository'
);
const MongoPizzaComponentTypeRepository = require(
    '../../../src/infrastructure/database/repositories/MongoPizzaComponentTypeRepository'
);

const ProductReferenceValidator = require(
    '../../../src/application/product/ProductReferenceValidator'
);
const UpdateProductService = require('../../../src/application/product/UpdateProductService');
const DefaultPizzaConfigurationValidator = require(
    '../../../src/application/predefinedPizza/DefaultPizzaConfigurationValidator'
);
const CreatePredefinedPizzaService = require(
    '../../../src/application/predefinedPizza/CreatePredefinedPizzaService'
);
const UpdateDefaultPizzaConfigurationService = require(
    '../../../src/application/predefinedPizza/UpdateDefaultPizzaConfigurationService'
);
const GetDefaultPizzaConfigurationService = require(
    '../../../src/application/predefinedPizza/GetDefaultPizzaConfigurationService'
);
const GetAvailablePizzaSizesService = require(
    '../../../src/application/predefinedPizza/GetAvailablePizzaSizesService'
);

describe('BCK10 - Predefined Pizza Integration', () => {
    let mongoServer;
    let productRepository;
    let pizzaSizeRepository;
    let componentTypeRepository;
    let services;
    let types;
    let sizes;
    let components;

    before(async () => {
        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri(), {
            serverSelectionTimeoutMS: 5000
        });

        productRepository = new MongoProductRepository();
        pizzaSizeRepository = new MongoPizzaSizeRepository();
        componentTypeRepository = new MongoPizzaComponentTypeRepository();

        const referenceValidator = new ProductReferenceValidator({
            productCategoryRepository: { findById: async () => ({ code: 'category-1', forPredefinedPizzas: true }) },
            allergenRepository: { findById: async () => null },
            pizzaComponentTypeRepository: componentTypeRepository
        });

        const configurationValidator = new DefaultPizzaConfigurationValidator({
            productRepository,
            pizzaComponentTypeRepository: componentTypeRepository
        });

        services = {
            create: new CreatePredefinedPizzaService(
                productRepository,
                referenceValidator,
                configurationValidator
            ),
            update: new UpdateDefaultPizzaConfigurationService(
                productRepository,
                configurationValidator
            ),
            getConfiguration: new GetDefaultPizzaConfigurationService(
                productRepository,
                componentTypeRepository
            ),
            getAvailableSizes: new GetAvailablePizzaSizesService(
                productRepository,
                pizzaSizeRepository
            ),
            updateProduct: new UpdateProductService(
                productRepository,
                referenceValidator
            )
        };
    }, { timeout: 120000 });

    beforeEach(async () => {
        await ProductModel.deleteMany({});
        await PizzaSizeModel.deleteMany({});
        await PizzaComponentTypeModel.deleteMany({});

        const saveType = data =>
            componentTypeRepository.save(PizzaComponentType.create(data));

        types = {
            dough: await saveType({ name: 'Base Dough', assemblyOrder: 1, minComponents: 1, maxComponents: 1 }),
            sauce: await saveType({ name: 'Base Sauce', assemblyOrder: 2, minComponents: 0, maxComponents: 1 }),
            cheese: await saveType({ name: 'Cheese', assemblyOrder: 3, minComponents: 0, maxComponents: 1 }),
            topping: await saveType({ name: 'Topping', assemblyOrder: 4, minComponents: 0, maxComponents: null })
        };

        sizes = {
            small: await pizzaSizeRepository.create(PizzaSize.create({ name: 'Small' })),
            large: await pizzaSizeRepository.create(PizzaSize.create({ name: 'Large' }))
        };

        const createComponent = async (name, type, sizeConfigurations, stockUnits) => {
            const product = new Product({
                id: randomUUID(),
                name,
                description: `${name} description`,
                categoryCode: 'category-1',
                pizzaComponentTypeCode: type.code,
                stockInformation: stockUnits === undefined ? null : { stockUnits }
            });

            for (const configuration of sizeConfigurations) {
                product.configureComponentSize(configuration);
            }

            return productRepository.create(product);
        };

        components = {
            dough: await createComponent('Traditional Dough', types.dough, [
                { pizzaSizeCode: sizes.small.code, price: 1 },
                { pizzaSizeCode: sizes.large.code, price: 2 }
            ]),
            sauce: await createComponent('Tomato Sauce', types.sauce, [
                { pizzaSizeCode: sizes.small.code, price: 0.5 },
                { pizzaSizeCode: sizes.large.code, price: 1 }
            ]),
            cheese: await createComponent('Mozzarella', types.cheese, [
                { pizzaSizeCode: sizes.small.code, price: 1, stockUnitsConsumed: 1 },
                { pizzaSizeCode: sizes.large.code, price: 2, stockUnitsConsumed: 3 }
            ], 2)
        };
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    }, { timeout: 30000 });

    const createMargherita = () =>
        services.create.execute({
            name: 'Margherita',
            description: 'Tomato, mozzarella and basil',
            categoryCode: 'category-1',
            components: [components.cheese.id, components.dough.id, components.sauce.id]
        });

    test('persists a predefined pizza with its default configuration', async () => {
        const created = await createMargherita();
        const found = await productRepository.findById(created.id);

        assert.strictEqual(found.isPredefinedPizza, true);
        assert.strictEqual(found.isSellable, true);
        assert.strictEqual(found.sellingInformation, null);
        assert.deepStrictEqual(found.defaultPizzaConfiguration, {
            components: [components.cheese.id, components.dough.id, components.sauce.id]
        });
    });

    test('does not persist a configuration without the mandatory base dough', async () => {
        await assert.rejects(
            services.create.execute({
                name: 'Invalid',
                description: 'No dough',
                categoryCode: 'category-1',
                components: [components.cheese.id]
            }),
            ValidationError
        );

        assert.strictEqual(
            await ProductModel.countDocuments({ name: 'Invalid' }),
            0
        );
    });

    test('consults the default configuration ordered by assembly order', async () => {
        const created = await createMargherita();

        const configuration = await services.getConfiguration.execute(created.id);

        assert.deepStrictEqual(
            configuration.components.map(component => component.name),
            ['Traditional Dough', 'Tomato Sauce', 'Mozzarella']
        );
        assert.strictEqual(configuration.components[0].pizzaComponentType.name, 'Base Dough');
    });

    test('updates and persists the default configuration', async () => {
        const created = await createMargherita();

        await services.update.execute(created.id, {
            components: [components.dough.id]
        });

        const found = await productRepository.findById(created.id);

        assert.deepStrictEqual(found.defaultPizzaConfiguration, {
            components: [components.dough.id]
        });
    });

    test('derives the available sizes from size configurations and stock', async () => {
        const created = await createMargherita();

        // Mozzarella has 2 stock units: enough for Small (1), not for Large (3).
        const result = await services.getAvailableSizes.execute(created.id);

        assert.deepStrictEqual(
            result.availablePizzaSizes.map(size => size.name),
            ['Small']
        );
    });

    test('keeps availability consistent when size configurations change', async () => {
        const created = await createMargherita();

        const sauce = await productRepository.findById(components.sauce.id);
        sauce.removeComponentSizeConfiguration(sizes.small.code);
        await productRepository.update(sauce);

        const result = await services.getAvailableSizes.execute(created.id);

        assert.deepStrictEqual(result.availablePizzaSizes, []);
    });

    test('detects components used in default configurations', async () => {
        await createMargherita();

        assert.strictEqual(
            await productRepository.isUsedInDefaultPizzaConfiguration(components.dough.id),
            true
        );
        assert.strictEqual(
            await productRepository.isUsedInDefaultPizzaConfiguration(randomUUID()),
            false
        );
    });

    test('prevents a component in use from losing its pizza component designation', async () => {
        await services.create.execute({
            name: 'Plain',
            description: 'Dough only',
            categoryCode: 'category-1',
            components: [components.dough.id]
        });

        const topping = await productRepository.create(new Product({
            id: randomUUID(),
            name: 'Olives',
            description: 'Black olives',
            categoryCode: 'category-1',
            isSellable: true,
            sellingInformation: {
                price: 1.50
            },
            pizzaComponentTypeCode: types.topping.code
        }));

        await services.create.execute({
            name: 'Olive',
            description: 'Dough and olives',
            categoryCode: 'category-1',
            components: [components.dough.id, topping.id]
        });

        await assert.rejects(
            services.updateProduct.execute(topping.id, { pizzaComponentTypeCode: null }),
            ConflictError
        );

        const found = await productRepository.findById(topping.id);
        assert.strictEqual(found.pizzaComponentTypeCode, types.topping.code);
    });
});
