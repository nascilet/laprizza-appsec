
const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');
const PlanningError = require('../errors/PlanningError');
const findConsumptionForecast = require('../consumptionForecast/findConsumptionForecast');
const listProducts = require('../planningExport/listProducts');
const buildPlanningDatasets = require('./buildPlanningDatasets');
const bomVersion = require('./bomVersion');
const describeProblems = require('../planning/describeProblems');
const SupplierScenarioPlanningAssembler = require('../supplier/SupplierScenarioPlanningAssembler');
const PlanningExecution = require('../../domain/planningExecution/PlanningExecution');

function today(now) {
    return now.toISOString().slice(0, 10);
}

// Errors that are not reported by the AI service are not explained to the
// client (ADR-0006), so their internal message is not stored either.
function executionError(error) {
    if (error instanceof PlanningError) {
        return { code: error.code, message: error.message, problems: error.problems };
    }

    return {
        code: 'EXECUTION_FAILED',
        message: 'Ocorreu um erro interno durante a execução.'
    };
}

// WEB07: executes a saved forecast through the AI service (AI05) and keeps the
// result with the inputs used. Products and stock are only read.
class ExecuteConsumptionForecastService {
    constructor(
        consumptionForecastRepository,
        productRepository,
        supplierScenarioRepository,
        planningExecutionRepository,
        calculateRequirementsService,
        idGenerator,
        supplierScenarioPlanningAssembler = new SupplierScenarioPlanningAssembler()
    ) {
        this.consumptionForecastRepository = consumptionForecastRepository;
        this.productRepository = productRepository;
        this.supplierScenarioRepository = supplierScenarioRepository;
        this.planningExecutionRepository = planningExecutionRepository;
        this.calculateRequirementsService = calculateRequirementsService;
        this.idGenerator = idGenerator;
        this.supplierScenarioPlanningAssembler = supplierScenarioPlanningAssembler;
    }

    async findConfirmedScenario(supplierScenarioId) {
        if (!supplierScenarioId) {
            return null;
        }

        const scenario = await this.supplierScenarioRepository.findById(supplierScenarioId);

        if (!scenario) {
            throw new NotFoundError('Cenário de fornecedores não encontrado.');
        }

        if (!scenario.confirmed) {
            throw new ConflictError(
                'Só um cenário de fornecedores confirmado pode ser usado numa execução.'
            );
        }

        return scenario;
    }

    async captureInputs(forecast, scenario, now) {
        const products = await listProducts(this.productRepository, { active: true });
        const { omittedEntriesMeaning, createdAt, updatedAt, ...forecastCopy } = forecast.toJSON();

        return {
            products,
            inputs: {
                forecast: forecastCopy,
                stockSnapshot: {
                    capturedAt: now,
                    items: products
                        .filter(product => product.stockInformation !== null)
                        .map(product => ({
                            productId: product.id,
                            stockUnits: product.stockInformation.stockUnits.value
                        }))
                },
                bom: {
                    version: bomVersion(products),
                    capturedAt: now
                },
                supplierScenario: scenario
                    ? {
                        id: scenario.id,
                        name: scenario.name,
                        version: scenario.version,
                        source: scenario.source,
                        simulated: scenario.simulated,
                        confirmedAt: scenario.confirmedAt
                    }
                    : null,
                // AI06: the exact data the planning service reads for this
                // execution (consistent snapshot, never mixed with later changes).
                planningDatasets: buildPlanningDatasets({
                    forecast: forecastCopy,
                    products,
                    offers: scenario
                        ? this.supplierScenarioPlanningAssembler.toPlanningOffers(scenario)
                        : []
                })
            }
        };
    }

    // A RUNNING execution left behind by an interruption would block the
    // forecast forever; it is closed as failed first.
    async closeStaleExecution(forecastId, now) {
        const running = await this.planningExecutionRepository.findRunningByForecastId(forecastId);

        if (running?.failIfStale(now)) {
            await this.planningExecutionRepository.save(running);
        }
    }

    async execute(forecastId, { referenceDate, supplierScenarioId } = {}) {
        const forecast = await findConsumptionForecast(
            this.consumptionForecastRepository,
            forecastId
        );

        const scenario = await this.findConfirmedScenario(supplierScenarioId);

        const now = new Date();
        const date = referenceDate ?? today(now);

        const { products, inputs } = await this.captureInputs(forecast, scenario, now);

        const execution = PlanningExecution.start({
            id: this.idGenerator.nextId(),
            referenceDate: date,
            inputs,
            startedAt: now
        });

        await this.closeStaleExecution(forecast.id, now);

        // Rejected with ConflictError while another execution of the same
        // forecast is RUNNING (unique index): no duplicate submissions.
        await this.planningExecutionRepository.create(execution);

        try {
            // The planning service pulls the datasets kept in this execution,
            // identified by the execution id (GetPlanningDatasetService).
            const result = await this.calculateRequirementsService.execute({
                forecastId: execution.id,
                referenceDate: date
            });

            if (result?.calculation) {
                result.calculation = {
                    ...result.calculation,
                    forecastId: forecast.id,
                    executionId: execution.id
                };
            }

            execution.complete(result);
        } catch (error) {
            if (error instanceof PlanningError) {
                error.problems = describeProblems(error.problems, products);
            }

            execution.fail(executionError(error));
            await this.planningExecutionRepository.save(execution);
            throw error;
        }

        return this.planningExecutionRepository.save(execution);
    }
}

module.exports = ExecuteConsumptionForecastService;
