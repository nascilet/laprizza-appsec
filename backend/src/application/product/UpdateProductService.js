
const Product = require('../../domain/product/Product');
const ValidationError = require('../errors/ValidationError');
const NotFoundError = require('../errors/NotFoundError');
const ConflictError = require('../errors/ConflictError');

class UpdateProductService {
    constructor(
        productRepository,
        productReferenceValidator
    ) {
        this.productRepository = productRepository;
        this.productReferenceValidator =
            productReferenceValidator;
    }

    async execute(id, changes) {
        if (
            !changes ||
            typeof changes !== 'object' ||
            Array.isArray(changes)
        ) {
            throw new ValidationError(
                'Invalid product changes.'
            );
        }

        const allowedFields = [
            'name',
            'description',
            'categoryCode',
            'allergenCodes',
            'isSellable',
            'sellingInformation',
            'stockInformation',
            'pizzaComponentTypeCode',
            'productionMode',
            'recipe',
            'measurementUnit',
            // Stock units consumed per pizza size, given when stock control
            // starts for a component that already has size configurations.
            'componentSizeStockUnits'
        ];

        for (const field of Object.keys(changes)) {
            if (!allowedFields.includes(field)) {
                throw new ValidationError(
                    `Unsupported product field: ${field}`
                );
            }
        }

        if (Object.keys(changes).length === 0) {
            throw new ValidationError(
                'At least one product field is required.'
            );
        }

        const existingProduct =
            await this.productRepository.findById(id);

        if (!existingProduct) {
            throw new NotFoundError(
                'Product not found.'
            );
        }

        // Optimistic locking: compared atomically by the repository.
        const expectedVersion = existingProduct.version;

        const hasStockChange =
            Object.prototype.hasOwnProperty.call(
                changes,
                'stockInformation'
            );

        const wasStockControlled =
            existingProduct.stockInformation !== null;

        const willBeStockControlled =
            hasStockChange
                ? changes.stockInformation !== null
                : wasStockControlled;

        let stockTransition = 'none';

        if (hasStockChange) {
            if (
                wasStockControlled &&
                willBeStockControlled
            ) {
                throw new ValidationError(
                    'Stock quantity cannot be modified through product updates. Use stock management operations.'
                );
            }

            if (
                !wasStockControlled &&
                willBeStockControlled
            ) {
                stockTransition = 'enable';
            }

            if (
                wasStockControlled &&
                !willBeStockControlled
            ) {
                stockTransition = 'disable';
            }
        }

        const previous = existingProduct.toJSON();

        const { componentSizeStockUnits, ...productChanges } = changes;

        const componentSizeConfigurations = this.withStockUnits(
            previous.componentSizeConfigurations ?? [],
            componentSizeStockUnits,
            willBeStockControlled
        );

        const product = new Product({
            ...previous,
            ...productChanges,
            componentSizeConfigurations,
            id: existingProduct.id,
            defaultPizzaConfiguration:
                existingProduct.defaultPizzaConfiguration ?? null
        });

        // Components of predefined pizzas cannot change type (BCK10).
        const componentTypeChanged =
            existingProduct.pizzaComponentTypeCode !==
            product.pizzaComponentTypeCode;

        if (
            componentTypeChanged &&
            await this.productRepository
                .isUsedInDefaultPizzaConfiguration(
                    product.id
                )
        ) {
            throw new ConflictError(
                product.pizzaComponentTypeCode === null
                    ? 'Product is used in a predefined pizza default configuration and must remain a pizza component.'
                    : 'Product is used in a predefined pizza default configuration. Its pizza component type cannot be changed.'
            );
        }

        // A recipe ingredient must be a pizza component (only pizzas have a
        // BOM), so it cannot stop being one while a recipe uses it.
        if (
            existingProduct.pizzaComponentTypeCode !== null &&
            product.pizzaComponentTypeCode === null &&
            await this.productRepository.isUsedInRecipe(product.id)
        ) {
            throw new ConflictError(
                'Product is an ingredient of a recipe and must remain a pizza component.'
            );
        }

        await this.productReferenceValidator.validate(
            product
        );

        const updateOptions = { stockTransition };

        if (expectedVersion !== undefined) {
            updateOptions.expectedVersion = expectedVersion;
        }

        return this.productRepository.update(
            product,
            updateOptions
        );
    }

    // Domain rule: a stock-controlled pizza component defines the stock it
    // consumes in every size. Stock control and that consumption can then be
    // set in one update, instead of removing the size configurations first.
    withStockUnits(configurations, stockUnits, willBeStockControlled) {
        if (stockUnits === undefined) {
            return configurations;
        }

        if (!willBeStockControlled) {
            throw new ValidationError(
                'Stock units per pizza size can only be given for stock-controlled products.'
            );
        }

        if (!Array.isArray(stockUnits)) {
            throw new ValidationError('Invalid stock units per pizza size.');
        }

        const unitsBySize = new Map();

        for (const { pizzaSizeCode, stockUnitsConsumed } of stockUnits) {
            if (!configurations.some(configuration => configuration.pizzaSizeCode === pizzaSizeCode)) {
                throw new ValidationError(
                    `The product has no configuration for pizza size: ${pizzaSizeCode}`
                );
            }

            unitsBySize.set(pizzaSizeCode, stockUnitsConsumed);
        }

        return configurations.map(configuration =>
            unitsBySize.has(configuration.pizzaSizeCode)
                ? { ...configuration, stockUnitsConsumed: unitsBySize.get(configuration.pizzaSizeCode) }
                : configuration
        );
    }
}

module.exports = UpdateProductService;
