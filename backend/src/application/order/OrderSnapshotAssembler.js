'use strict';

const ValidationError = require('../errors/ValidationError');
const ServiceUnavailableError = require('../errors/ServiceUnavailableError');
const DomainValidationError = require('../../domain/errors/DomainValidationError');
const OrderedPizzaSnapshot = require('../../domain/order/OrderedPizzaSnapshot');
const PizzaConfiguration = require('../../domain/product/PizzaConfiguration');
const OrderItem = require('../../domain/order/OrderItem');
const Order = require('../../domain/order/Order');
const GetAvailablePizzaSizesService = require('../predefinedPizza/GetAvailablePizzaSizesService');

// Scheduling and demonstrations assume sufficient ingredients (Sprint 3 scope
// rules), so stock never prevents an order; shortages are analysed by AI01.
const IGNORED_AVAILABILITY_REASONS = new Set([
    GetAvailablePizzaSizesService.UNAVAILABILITY_REASONS.INSUFFICIENT_STOCK
]);

const { KINDS } = OrderedPizzaSnapshot;

const ERROR_CODES = Object.freeze({
    ITEM_NOT_PIZZA: 'ITEM_NOT_PIZZA',
    PIZZA_CONFIGURATION_INVALID: 'PIZZA_CONFIGURATION_INVALID',
    SIZE_UNAVAILABLE: 'SIZE_UNAVAILABLE',
    DOUGH_UNITS_MISSING: 'DOUGH_UNITS_MISSING',
    QUANTITY_INVALID: 'QUANTITY_INVALID',
    TOO_MANY_PIZZAS: 'TOO_MANY_PIZZAS'
});

function problem(path, code, message, extra = {}) {
    return new ValidationError(message, [{ path, code, message, ...extra }]);
}

// Validates the requested pizzas with the existing catalogue rules and builds
// their order-time snapshots. Nothing is stored and no stock is checked.
class OrderSnapshotAssembler {
    constructor({
        productRepository,
        pizzaSizeRepository,
        pizzaConfigurationValidator,
        getAvailablePizzaSizesService,
        preparationTimingRulesRepository
    }) {
        this.productRepository = productRepository;
        this.pizzaSizeRepository = pizzaSizeRepository;
        this.pizzaConfigurationValidator = pizzaConfigurationValidator;
        this.availability = getAvailablePizzaSizesService;
        this.preparationTimingRulesRepository = preparationTimingRulesRepository;
    }

    // The component type with the DOUGH role in the active timing rules
    // (BCK13); its stock units in the size are the dough units of AI07.
    async doughComponentTypeCode() {
        const rules = await this.preparationTimingRulesRepository.findActive();

        if (!rules) {
            throw new ServiceUnavailableError('Não existem regras de tempo de preparação ativas.');
        }

        return rules.doughComponentTypeCode;
    }

    async assemble(items) {
        if (!Array.isArray(items) || items.length === 0) {
            throw problem('items', ERROR_CODES.ITEM_NOT_PIZZA, 'A encomenda tem de ter pelo menos uma pizza.');
        }

        const doughTypeCode = await this.doughComponentTypeCode();
        const lines = [];

        for (const [index, item] of items.entries()) {
            const path = `items[${index}]`;

            if (!Number.isSafeInteger(item?.quantity) || item.quantity < 1 || item.quantity > OrderItem.MAX_QUANTITY) {
                throw problem(
                    `${path}.quantity`,
                    ERROR_CODES.QUANTITY_INVALID,
                    `A quantidade de cada pizza tem de ser um inteiro entre 1 e ${OrderItem.MAX_QUANTITY}.`
                );
            }

            lines.push({
                lineNo: index + 1,
                quantity: item.quantity,
                pizza: await this.snapshotOf(item, path, doughTypeCode)
            });
        }

        const pizzaCount = lines.reduce((total, line) => total + line.quantity, 0);

        if (pizzaCount > Order.MAX_PIZZAS_PER_ORDER) {
            throw problem(
                'items',
                ERROR_CODES.TOO_MANY_PIZZAS,
                `Uma encomenda pode ter no máximo ${Order.MAX_PIZZAS_PER_ORDER} pizzas.`
            );
        }

        return lines;
    }

    async snapshotOf(item, path, doughTypeCode) {
        if (item.kind === KINDS.PREDEFINED) {
            const pizza = await this.findPredefinedPizza(item.productId, `${path}.productId`);

            return this.buildSnapshot({
                kind: KINDS.PREDEFINED,
                source: pizza,
                componentIds: pizza.defaultPizzaConfiguration.components,
                pizzaSizeCode: item.pizzaSizeCode,
                path,
                doughTypeCode
            });
        }

        if (item.kind === KINDS.PERSONALIZED) {
            const source = item.sourceProductId
                ? await this.findPredefinedPizza(item.sourceProductId, `${path}.sourceProductId`)
                : null;

            let configuration;

            try {
                configuration = new PizzaConfiguration({ components: item.components });
            } catch (error) {
                if (error instanceof DomainValidationError) {
                    throw problem(`${path}.components`, ERROR_CODES.PIZZA_CONFIGURATION_INVALID, error.message);
                }

                throw error;
            }

            return this.buildSnapshot({
                kind: KINDS.PERSONALIZED,
                source,
                componentIds: [...configuration.components],
                pizzaSizeCode: item.pizzaSizeCode,
                path,
                doughTypeCode
            });
        }

        throw problem(
            `${path}.kind`,
            ERROR_CODES.ITEM_NOT_PIZZA,
            'Nesta versão só é possível encomendar pizzas predefinidas ou personalizadas.'
        );
    }

    async findPredefinedPizza(productId, path) {
        const product = typeof productId === 'string' && productId.trim()
            ? await this.productRepository.findById(productId.trim())
            : null;

        if (!product) {
            throw problem(path, ERROR_CODES.ITEM_NOT_PIZZA, `O produto ${productId} não existe.`);
        }

        if (!product.isPredefinedPizza) {
            throw problem(
                path,
                ERROR_CODES.ITEM_NOT_PIZZA,
                `O produto ${product.name} não é uma pizza: nesta versão só se encomendam pizzas.`
            );
        }

        if (!product.active) {
            throw problem(path, ERROR_CODES.SIZE_UNAVAILABLE, `A pizza ${product.name} não está disponível.`);
        }

        return product;
    }

    async buildSnapshot({ kind, source, componentIds, pizzaSizeCode, path, doughTypeCode }) {
        let components;

        try {
            ({ components } = await this.pizzaConfigurationValidator.validate(componentIds, {
                label: 'Pizza configuration'
            }));
        } catch (error) {
            if (error instanceof ValidationError) {
                throw problem(`${path}.components`, ERROR_CODES.PIZZA_CONFIGURATION_INVALID, error.message);
            }

            throw error;
        }

        const pizzaSize = typeof pizzaSizeCode === 'string' && pizzaSizeCode.trim()
            ? await this.pizzaSizeRepository.findById(pizzaSizeCode.trim())
            : null;

        if (!pizzaSize) {
            throw problem(
                `${path}.pizzaSizeCode`,
                ERROR_CODES.SIZE_UNAVAILABLE,
                `O tamanho de pizza ${pizzaSizeCode} não existe.`
            );
        }

        const problems = components
            .map(product => this.availability.problemIn({ id: product.id, product }, pizzaSize.code))
            .filter(found => found && !IGNORED_AVAILABILITY_REASONS.has(found.reason));

        if (problems.length > 0) {
            throw problem(
                `${path}.pizzaSizeCode`,
                ERROR_CODES.SIZE_UNAVAILABLE,
                `A pizza não está disponível no tamanho ${pizzaSize.name}.`,
                { problems }
            );
        }

        const snapshotComponents = components.map(product => {
            const configuration = product.findComponentSizeConfiguration(pizzaSize.code);

            return {
                productId: product.id,
                name: product.name,
                pizzaComponentTypeCode: product.pizzaComponentTypeCode,
                stockUnitsConsumed: configuration.stockUnitsConsumed?.value ?? null,
                isAggregate: product.productionMode !== null,
                unitPrice: configuration.price,
                allergenCodes: [...product.allergenCodes]
            };
        });

        const doughs = snapshotComponents.filter(
            component => component.pizzaComponentTypeCode === doughTypeCode
        );
        const doughUnits = doughs.length === 1 ? doughs[0].stockUnitsConsumed : null;

        if (!Number.isSafeInteger(doughUnits) || doughUnits < 1) {
            throw problem(
                `${path}.pizzaSizeCode`,
                ERROR_CODES.DOUGH_UNITS_MISSING,
                `A pizza tem de ter uma massa com unidades definidas no tamanho ${pizzaSize.name}.`
            );
        }

        return new OrderedPizzaSnapshot({
            kind,
            sourceProductId: source?.id ?? null,
            name: kind === KINDS.PREDEFINED
                ? source.name
                : (source ? `${source.name} (personalizada)` : 'Pizza personalizada'),
            pizzaSizeCode: pizzaSize.code,
            sizeName: pizzaSize.name,
            components: snapshotComponents,
            allergenCodes: kind === KINDS.PREDEFINED ? [...source.allergenCodes] : [],
            doughUnits
        });
    }
}

OrderSnapshotAssembler.ERROR_CODES = ERROR_CODES;

module.exports = OrderSnapshotAssembler;
