
const SellingInformation = require('./SellingInformation');
const StockInformation = require('./StockInformation');
const ComponentSizeConfiguration = require('./ComponentSizeConfiguration');
const PizzaConfiguration = require('./PizzaConfiguration');
const ProductionMode = require('./ProductionMode');
const Recipe = require('./Recipe');
const MeasurementUnit = require('./MeasurementUnit');
const DomainValidationError = require('../errors/DomainValidationError');

class Product {
    #id;
    #name;
    #description;
    #categoryCode;
    #allergenCodes;
    #isSellable;
    #sellingInformation;
    #stockInformation;
    #pizzaComponentTypeCode;
    #active;
    #defaultPizzaConfiguration;
    #componentSizeConfigurations;
    #productionMode;
    #measurementUnit;
    #recipe;

    constructor({
                    id,
                    name,
                    description,
                    categoryCode,
                    allergenCodes = [],
                    isSellable = false,
                    sellingInformation = null,
                    stockInformation = null,
                    pizzaComponentTypeCode = null,
                    active = true,
                    defaultPizzaConfiguration = null,
                    componentSizeConfigurations = [],
                    productionMode = null,
                    recipe = null,
                    measurementUnit = null
                }) {
        if (typeof id !== 'string' || !id.trim()) {
            throw new DomainValidationError(
                'Product id is required.'
            );
        }

        this.#id = id.trim();

        this.#name = undefined;
        this.#description = undefined;
        this.#categoryCode = undefined;
        this.#allergenCodes = [];
        this.#isSellable = false;
        this.#sellingInformation = null;
        this.#stockInformation = null;
        this.#pizzaComponentTypeCode = null;
        this.#active = true;
        this.#productionMode = null;
        this.#recipe = null;
        this.#measurementUnit = null;

        this.#componentSizeConfigurations =
            Product.#toComponentSizeConfigurations(
                componentSizeConfigurations
            );

        this.#defaultPizzaConfiguration =
            Product.#toPizzaConfiguration(
                defaultPizzaConfiguration
            );

        this.update({
            name,
            description,
            categoryCode,
            allergenCodes,
            isSellable,
            sellingInformation,
            stockInformation,
            pizzaComponentTypeCode,
            active,
            productionMode,
            recipe,
            measurementUnit
        });
    }

    get id() {
        return this.#id;
    }

    get name() {
        return this.#name;
    }

    get description() {
        return this.#description;
    }

    get categoryCode() {
        return this.#categoryCode;
    }

    get allergenCodes() {
        return [...this.#allergenCodes];
    }

    get isSellable() {
        return this.#isSellable;
    }

    get sellingInformation() {
        return this.#sellingInformation;
    }

    get stockInformation() {
        return this.#stockInformation;
    }

    get pizzaComponentTypeCode() {
        return this.#pizzaComponentTypeCode;
    }

    get active() {
        return this.#active;
    }

    get measurementUnit() {
        return this.#measurementUnit;
    }

    get productionMode() {
        return this.#productionMode;
    }

    get recipe() {
        return this.#recipe?.toJSON() ?? null;
    }

    get isPizzaComponent() {
        return this.#pizzaComponentTypeCode !== null;
    }

    get isPredefinedPizza() {
        return this.#defaultPizzaConfiguration !== null;
    }

    get defaultPizzaConfiguration() {
        return this.#defaultPizzaConfiguration?.toJSON() ?? null;
    }

    get componentSizeConfigurations() {
        return [...this.#componentSizeConfigurations];
    }

    update(changes = {}) {
        if (
            changes === null ||
            typeof changes !== 'object' ||
            Array.isArray(changes)
        ) {
            throw new DomainValidationError(
                'Product changes must be an object.'
            );
        }

        const allowedFields = new Set([
            'name',
            'description',
            'categoryCode',
            'allergenCodes',
            'isSellable',
            'sellingInformation',
            'stockInformation',
            'pizzaComponentTypeCode',
            'active',
            'productionMode',
            'recipe',
            'measurementUnit'
        ]);

        for (const field of Object.keys(changes)) {
            if (!allowedFields.has(field)) {
                throw new DomainValidationError(
                    `Product field cannot be updated: ${field}.`
                );
            }
        }

        const current = this.toState();
        const next = {
            ...current,
            ...changes
        };

        const required = (value, label) => {
            if (
                typeof value !== 'string' ||
                !value.trim()
            ) {
                throw new DomainValidationError(
                    `${label} is required.`
                );
            }

            return value.trim();
        };

        next.name = required(
            next.name,
            'Product name'
        );

        next.description = required(
            next.description,
            'Product description'
        );

        next.categoryCode = required(
            next.categoryCode,
            'Product category'
        );

        if (!Array.isArray(next.allergenCodes)) {
            throw new DomainValidationError(
                'Allergen identifiers must be an array.'
            );
        }

        next.allergenCodes = next.allergenCodes.map(id =>
            required(id, 'Allergen identifier')
        );

        if (
            new Set(next.allergenCodes).size !==
            next.allergenCodes.length
        ) {
            throw new DomainValidationError(
                'Duplicate allergens are not allowed.'
            );
        }

        if (
            typeof next.isSellable !== 'boolean' ||
            typeof next.active !== 'boolean'
        ) {
            throw new DomainValidationError(
                'Sellable and active flags must be booleans.'
            );
        }

        if (next.pizzaComponentTypeCode !== null) {
            next.pizzaComponentTypeCode = required(
                next.pizzaComponentTypeCode,
                'Pizza component type'
            );
        }

        if (next.sellingInformation != null) {
            next.sellingInformation =
                new SellingInformation(
                    next.sellingInformation
                );
        } else {
            next.sellingInformation = null;
        }

        if (next.stockInformation != null) {
            next.stockInformation =
                new StockInformation(
                    next.stockInformation
                );
        } else {
            next.stockInformation = null;
        }

        next.productionMode =
            next.productionMode == null
                ? null
                : ProductionMode.validate(next.productionMode);

        next.recipe =
            next.recipe == null
                ? null
                : new Recipe(next.recipe);

        // Every product counts its stock units in a measure; a predefined
        // pizza has no stock of its own, so it has none.
        if (this.#defaultPizzaConfiguration !== null) {
            if (next.measurementUnit != null) {
                throw new DomainValidationError(
                    'A predefined pizza cannot have a measurement unit.'
                );
            }

            next.measurementUnit = null;
        } else {
            next.measurementUnit = next.measurementUnit == null
                ? MeasurementUnit.DEFAULT
                : MeasurementUnit.validate(next.measurementUnit);
        }

        // Only internally produced products are expanded into ingredients.
        if (
            next.recipe !== null &&
            next.productionMode !== ProductionMode.VALUES.INTERNAL
        ) {
            throw new DomainValidationError(
                'Only internally produced products can have a recipe.'
            );
        }

        // Only pizzas have a BOM, defined by their Pizza Components (forum
        // clarification). A recipe is the composition of an internally
        // produced aggregate used in pizzas (AI01/AI06), so only a pizza
        // component can have one.
        if (
            next.recipe !== null &&
            next.pizzaComponentTypeCode === null
        ) {
            throw new DomainValidationError(
                'Only pizza components can have a recipe.'
            );
        }

        if (next.recipe?.includes(this.#id)) {
            throw new DomainValidationError(
                'A product cannot be an ingredient of its own recipe.'
            );
        }

        const predefined =
            this.#defaultPizzaConfiguration !== null;

        // A pizza's composition is its PizzaConfiguration; a recipe would count it twice.
        if (
            predefined &&
            (next.productionMode !== null || next.recipe !== null)
        ) {
            throw new DomainValidationError(
                'A predefined pizza cannot have a production mode or a recipe.'
            );
        }

        if (
            predefined &&
            next.pizzaComponentTypeCode !== null
        ) {
            throw new DomainValidationError(
                'A predefined pizza cannot be a pizza component.'
            );
        }

        if (
            predefined &&
            !next.isSellable
        ) {
            throw new DomainValidationError(
                'Predefined pizza must be sellable.'
            );
        }

        if (
            predefined &&
            next.sellingInformation !== null
        ) {
            throw new DomainValidationError(
                'Predefined pizza cannot have a fixed selling price.'
            );
        }

        // A predefined pizza is prepared when ordered, so it has no stock of its own.
        if (
            predefined &&
            next.stockInformation !== null
        ) {
            throw new DomainValidationError(
                'A predefined pizza cannot be stock-controlled.'
            );
        }

        if (
            !next.isSellable &&
            next.pizzaComponentTypeCode === null
        ) {
            throw new DomainValidationError(
                'A product must be sellable, a pizza component, or both.'
            );
        }

        if (
            next.isSellable &&
            !predefined &&
            next.sellingInformation === null
        ) {
            throw new DomainValidationError(
                'Directly sellable product requires selling information.'
            );
        }

        if (
            !next.isSellable &&
            next.sellingInformation !== null
        ) {
            throw new DomainValidationError(
                'Non-sellable product cannot have selling information.'
            );
        }

        let componentSizeConfigurations =
            this.#componentSizeConfigurations;

        if (
            componentSizeConfigurations.length > 0 &&
            next.pizzaComponentTypeCode === null
        ) {
            throw new DomainValidationError(
                'A product with component size configurations must remain a pizza component.'
            );
        }

        if (
            next.stockInformation !== null &&
            componentSizeConfigurations.some(
                configuration =>
                    configuration.stockUnitsConsumed === null
            )
        ) {
            throw new DomainValidationError(
                'Stock control requires stock units consumed in every component size configuration.'
            );
        }

        if (next.stockInformation === null) {
            next.sellingInformation =
                next.sellingInformation?.withoutStockUnits() ?? null;

            componentSizeConfigurations =
                componentSizeConfigurations.map(
                    configuration =>
                        configuration.withoutStockUnits()
                );
        }

        // Commit only after every check, so a rejected update leaves the product unchanged.
        this.#name = next.name;
        this.#description = next.description;
        this.#categoryCode = next.categoryCode;
        this.#allergenCodes = [...next.allergenCodes];
        this.#isSellable = next.isSellable;
        this.#sellingInformation =
            next.sellingInformation;
        this.#stockInformation =
            next.stockInformation;
        this.#pizzaComponentTypeCode =
            next.pizzaComponentTypeCode;
        this.#active = next.active;
        this.#productionMode = next.productionMode;
        this.#recipe = next.recipe;
        this.#measurementUnit = next.measurementUnit;

        this.#componentSizeConfigurations =
            componentSizeConfigurations;
    }

    increaseStock(quantity) {
        if (this.#stockInformation === null) {
            throw new DomainValidationError(
                'Stock can only be adjusted for stock-controlled products.'
            );
        }

        this.#stockInformation =
            this.#stockInformation.increase(quantity);

        return this.#stockInformation;
    }

    decreaseStock(quantity) {
        if (this.#stockInformation === null) {
            throw new DomainValidationError(
                'Stock can only be adjusted for stock-controlled products.'
            );
        }

        this.#stockInformation =
            this.#stockInformation.decrease(quantity);

        return this.#stockInformation;
    }

    activate() {
        this.update({
            active: true
        });
    }

    deactivate() {
        this.update({
            active: false
        });
    }

    defineDefaultPizzaConfiguration(configuration) {
        if (!this.isPredefinedPizza) {
            throw new DomainValidationError(
                'Only predefined pizzas have a default pizza configuration.'
            );
        }

        if (
            configuration === null ||
            configuration === undefined
        ) {
            throw new DomainValidationError(
                'Default pizza configuration is required.'
            );
        }

        this.#defaultPizzaConfiguration =
            Product.#toPizzaConfiguration(configuration);
    }

    findComponentSizeConfiguration(pizzaSizeCode) {
        return this.#componentSizeConfigurations.find(
            configuration =>
                configuration.pizzaSizeCode === pizzaSizeCode
        ) ?? null;
    }

    configureComponentSize({
                               pizzaSizeCode,
                               price,
                               stockUnitsConsumed = null
                           }) {
        if (this.#pizzaComponentTypeCode === null) {
            throw new DomainValidationError(
                'Only products designated as pizza components can have component size configurations.'
            );
        }

        const stockControlled =
            this.#stockInformation !== null;

        if (
            stockControlled &&
            stockUnitsConsumed === null
        ) {
            throw new DomainValidationError(
                'Stock units consumed are required for stock-controlled pizza components.'
            );
        }

        if (
            !stockControlled &&
            stockUnitsConsumed !== null
        ) {
            throw new DomainValidationError(
                'Stock units consumed can only be defined for stock-controlled products.'
            );
        }

        const configuration =
            new ComponentSizeConfiguration({
                pizzaSizeCode,
                price,
                stockUnitsConsumed
            });

        const created =
            this.findComponentSizeConfiguration(
                configuration.pizzaSizeCode
            ) === null;

        if (created) {
            this.#componentSizeConfigurations = [
                ...this.#componentSizeConfigurations,
                configuration
            ];
        } else {
            this.#componentSizeConfigurations =
                this.#componentSizeConfigurations.map(
                    existing =>
                        existing.pizzaSizeCode ===
                        configuration.pizzaSizeCode
                            ? configuration
                            : existing
                );
        }

        return {
            configuration,
            created
        };
    }

    removeComponentSizeConfiguration(pizzaSizeCode) {
        if (
            this.findComponentSizeConfiguration(
                pizzaSizeCode
            ) === null
        ) {
            return false;
        }

        this.#componentSizeConfigurations =
            this.#componentSizeConfigurations.filter(
                configuration =>
                    configuration.pizzaSizeCode !== pizzaSizeCode
            );

        return true;
    }

    toState() {
        return {
            name: this.#name,
            description: this.#description,
            categoryCode: this.#categoryCode,
            allergenCodes: [...this.#allergenCodes],
            isSellable: this.#isSellable,

            sellingInformation:
                this.#sellingInformation?.toJSON() ?? null,

            stockInformation:
                this.#stockInformation?.toJSON() ?? null,

            pizzaComponentTypeCode:
            this.#pizzaComponentTypeCode,

            active: this.#active,

            productionMode: this.#productionMode,

            measurementUnit: this.#measurementUnit,

            recipe: this.#recipe?.toJSON() ?? null,

            defaultPizzaConfiguration:
                this.#defaultPizzaConfiguration?.toJSON() ?? null,

            componentSizeConfigurations:
                this.#componentSizeConfigurations.map(
                    configuration =>
                        configuration.toJSON()
                )
        };
    }

    toJSON() {
        return {
            id: this.#id,
            ...this.toState()
        };
    }

    static #toPizzaConfiguration(configuration) {
        if (
            configuration === null ||
            configuration === undefined
        ) {
            return null;
        }

        return configuration instanceof PizzaConfiguration
            ? configuration
            : new PizzaConfiguration(configuration);
    }

    static #toComponentSizeConfigurations(configurations) {
        const list = configurations ?? [];

        if (!Array.isArray(list)) {
            throw new DomainValidationError(
                'Component size configurations must be an array.'
            );
        }

        const result = list.map(configuration =>
            configuration instanceof ComponentSizeConfiguration
                ? configuration
                : new ComponentSizeConfiguration(configuration)
        );

        const pizzaSizeCodes = result.map(
            configuration =>
                configuration.pizzaSizeCode
        );

        if (
            new Set(pizzaSizeCodes).size !==
            pizzaSizeCodes.length
        ) {
            throw new DomainValidationError(
                'Only one component size configuration is allowed per pizza size.'
            );
        }

        return result;
    }
}

module.exports = Product;
