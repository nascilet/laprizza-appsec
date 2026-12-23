const PlanningExecutionRepository = require(
    '../../../application/interfaces/PlanningExecutionRepository'
);
const PlanningExecution = require('../../../domain/planningExecution/PlanningExecution');
const PlanningExecutionModel = require('../models/PlanningExecutionModel');
const { withDuplicateKeyAsConflict } = require('../duplicateKey');

// The planning datasets are only needed by the planning service (AI06).
const SUMMARY_FIELDS = '-result -inputs.planningDatasets';

function toDomain(document) {
    if (!document) {
        return null;
    }

    return new PlanningExecution({
        id: document._id,
        forecastId: document.forecastId,
        referenceDate: document.referenceDate,
        inputs: document.inputs,
        status: document.status,
        result: document.result ?? null,
        error: document.error ?? null,
        startedAt: document.startedAt,
        finishedAt: document.finishedAt ?? null
    });
}

class MongoPlanningExecutionRepository extends PlanningExecutionRepository {
    async create(execution) {
        await withDuplicateKeyAsConflict(
            () => PlanningExecutionModel.init().then(() => PlanningExecutionModel.create({
                _id: execution.id,
                forecastId: execution.forecastId,
                referenceDate: execution.referenceDate,
                status: execution.status,
                inputs: execution.inputs,
                startedAt: execution.startedAt
            })),
            'Já existe uma execução desta previsão em curso. Aguarde que termine.'
        );

        return execution;
    }

    async save(execution) {
        const document = await PlanningExecutionModel.findByIdAndUpdate(
            execution.id,
            {
                $set: {
                    status: execution.status,
                    result: execution.result,
                    error: execution.error,
                    finishedAt: execution.finishedAt
                }
            },
            { returnDocument: 'after' }
        ).lean();

        return toDomain(document);
    }

    async findById(id) {
        if (typeof id !== 'string') {
            return null;
        }

        return toDomain(await PlanningExecutionModel.findById(id).lean());
    }

    async findRunningByForecastId(forecastId) {
        return toDomain(
            await PlanningExecutionModel.findOne({ forecastId, status: 'RUNNING' }).lean()
        );
    }

    // Summaries: the result is left out, the inputs are kept for traceability.
    async search({ forecastId } = {}) {
        const query = forecastId ? { forecastId } : {};

        const documents = await PlanningExecutionModel
            .find(query)
            .select(SUMMARY_FIELDS)
            .sort({ startedAt: -1, _id: -1 })
            .lean();

        return documents.map(toDomain);
    }
}

module.exports = MongoPlanningExecutionRepository;
