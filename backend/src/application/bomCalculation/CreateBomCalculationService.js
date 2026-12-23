const PlanningError = require('../errors/PlanningError');
const ValidationError = require('../errors/ValidationError');
const listProducts = require('../planningExport/listProducts');
const buildPlanningDatasets = require('../planningExecution/buildPlanningDatasets');
const bomVersion = require('../planningExecution/bomVersion');
const describeProblems = require('../planning/describeProblems');
const BomCalculation = require('../../domain/bomCalculation/BomCalculation');

const { MODE } = BomCalculation;

function today(now) {
    return now.toISOString().slice(0, 10);
}

// Errors not reported by the AI service are not explained to the client
// (ADR-0006), so their internal message is not stored either.
function calculationError(error) {
    if (error instanceof PlanningError) {
        return { code: error.code, message: error.message, problems: error.problems };
    }

    return { code: 'CALCULATION_FAILED', message: 'Ocorreu um erro interno durante o cálculo.' };
}

// An actual order line is planned as its own pizza, with the composition
// frozen in the order, so personalized pizzas are covered too.
function linesOf(order) {
    return order.items.map(item => ({
        productId: `${order.orderNumber}-L${item.lineNo}`,
        pizzaSizeCode: item.pizza.pizzaSizeCode,
        quantity: item.quantity,
        components: item.pizza.components.map(component => ({
            productId: component.productId,
            quantity: component.stockUnitsConsumed ?? 0
        }))
    }));
}

// Simulated orders without an identifier get one, unique within the
// calculation.
function withOrderIds(orders, calculationId) {
    return orders.map((order, index) => ({
        orderId: order.orderId ?? `SIM-${calculationId.slice(-6)}-${index + 1}`,
        items: order.items.map(({ productId, pizzaSizeCode, quantity }) => ({ productId, pizzaSizeCode, quantity }))
    }));
}

// AI01 + AI05/AI06: Bill of Materials of pizza orders on the actual catalogue.
// Simulated orders are validated like forecast entries (known, active
// predefined pizzas with an applicable size). Operational orders are the
// confirmed orders of BCK12, identified by their order number, and their
// pizzas come from the order. The planning service reads the inputs by the
// calculation identifier. Products and stock are only read.
class CreateBomCalculationService {
    constructor(
        productRepository,
        bomCalculationRepository,
        planningService,
        forecastEntryReferenceValidator,
        idGenerator,
        orderRepository
    ) {
        this.productRepository = productRepository;
        this.bomCalculationRepository = bomCalculationRepository;
        this.planningService = planningService;
        this.forecastEntryReferenceValidator = forecastEntryReferenceValidator;
        this.idGenerator = idGenerator;
        this.orderRepository = orderRepository;
    }

    // Actual orders must bring their identifier: with a new one generated in
    // each calculation, recalculating the same order would not be recognized
    // and its consumption could be confirmed twice.
    validateOrderIds(orders, mode) {
        if (mode !== MODE.OPERATIONAL) {
            return;
        }

        const details = orders
            .map((order, index) => ({ order, index }))
            .filter(({ order }) => !order.orderId)
            .map(({ index }) => ({
                path: `orders[${index}].orderId`,
                message: 'Uma encomenda real tem de ter o seu identificador.'
            }));

        if (details.length > 0) {
            throw new ValidationError(details[0].message, details);
        }
    }

    async loadActualOrders(orders) {
        const details = [];
        const loaded = [];

        for (const [index, order] of orders.entries()) {
            if (order.items !== undefined) {
                details.push({
                    path: `orders[${index}].items`,
                    message: 'Numa encomenda real as pizzas vêm da própria encomenda.'
                });
                continue;
            }

            const actual = await this.orderRepository.findByOrderNumber(order.orderId);

            if (!actual) {
                details.push({
                    path: `orders[${index}].orderId`,
                    message: `A encomenda ${order.orderId} não existe.`
                });
                continue;
            }

            loaded.push({ orderId: actual.orderNumber, items: linesOf(actual) });
        }

        if (details.length > 0) {
            throw new ValidationError(details[0].message, details);
        }

        return loaded;
    }

    async validateOrders(orders) {
        const ids = orders.map(order => order.orderId).filter(Boolean);
        const repeated = ids.find((id, index) => ids.indexOf(id) !== index);

        if (repeated) {
            throw new ValidationError(`A encomenda ${repeated} aparece mais do que uma vez.`, [
                { path: 'orders', message: `A encomenda ${repeated} aparece mais do que uma vez.` }
            ]);
        }
    }

    async validateSimulatedItems(orders) {
        const missing = orders.findIndex(order => !Array.isArray(order.items) || order.items.length === 0);

        if (missing !== -1) {
            throw new ValidationError('Uma encomenda simulada tem de ter pizzas.', [
                { path: `orders[${missing}].items`, message: 'Uma encomenda simulada tem de ter pizzas.' }
            ]);
        }

        // Every line must be a pizza: the BOM is calculated for ordered pizzas.
        const paths = [];
        const entries = [];

        orders.forEach((order, i) => order.items.forEach((item, j) => {
            paths.push(`orders[${i}].items[${j}]`);
            entries.push({ productId: item.productId, pizzaSizeCode: item.pizzaSizeCode ?? null });
        }));

        try {
            await this.forecastEntryReferenceValidator.validate(entries);
        } catch (error) {
            if (!(error instanceof ValidationError)) {
                throw error;
            }

            const details = (error.details ?? []).map(detail => ({
                ...detail,
                path: detail.path?.replace(/^entries\[(\d+)\]/, (_, index) => paths[Number(index)])
            }));

            throw new ValidationError(details[0]?.message ?? error.message, details);
        }
    }

    async captureInputs(orders, mode, now) {
        const products = await listProducts(this.productRepository, { active: true });
        const date = today(now);

        const entries = orders.flatMap(order => order.items.map(item => ({
            date,
            productId: item.productId,
            pizzaSizeCode: item.pizzaSizeCode,
            quantity: item.quantity,
            orderId: order.orderId,
            ...(item.components ? { components: item.components } : {})
        })));

        return {
            products,
            inputs: {
                source: mode === MODE.OPERATIONAL ? 'ACTUAL' : 'SIMULATED',
                stockSnapshot: {
                    capturedAt: now,
                    items: products
                        .filter(product => product.stockInformation !== null)
                        .map(product => ({
                            productId: product.id,
                            stockUnits: product.stockInformation.stockUnits.value
                        }))
                },
                bom: { version: bomVersion(products), capturedAt: now },
                // AI06: exactly what the planning service reads.
                planningDatasets: buildPlanningDatasets({ forecast: { entries }, products })
            }
        };
    }

    async execute({ orders, mode = MODE.SIMULATION }, { userId = null } = {}) {
        this.validateOrderIds(orders, mode);
        await this.validateOrders(orders);

        let actualOrders = null;

        if (mode === MODE.OPERATIONAL) {
            actualOrders = await this.loadActualOrders(orders);
        } else {
            await this.validateSimulatedItems(orders);
        }

        const now = new Date();
        const id = this.idGenerator.nextId();
        const identified = actualOrders ?? withOrderIds(orders, id);
        const { products, inputs } = await this.captureInputs(identified, mode, now);

        const calculation = BomCalculation.start({
            id,
            mode,
            orders: identified,
            inputs,
            requestedBy: userId,
            startedAt: now
        });

        await this.bomCalculationRepository.create(calculation);

        try {
            const result = await this.planningService.calculateBom({
                calculationId: calculation.id,
                scenarioId: calculation.id
            });

            const names = new Map(products.map(product => [product.id, product.name]));

            calculation.complete({
                ...result,
                items: (result.items ?? []).map(item => ({ ...item, name: names.get(item.itemId) ?? null }))
            });
        } catch (error) {
            if (error instanceof PlanningError) {
                error.problems = describeProblems(error.problems, products);
            }

            calculation.fail(calculationError(error));
            await this.bomCalculationRepository.save(calculation);
            throw error;
        }

        return this.bomCalculationRepository.save(calculation);
    }
}

module.exports = CreateBomCalculationService;
