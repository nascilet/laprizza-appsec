const crypto = require('node:crypto');

const { isOpaqueId } = require('../../domain/shared/identity');

const NotFoundError = require('../errors/NotFoundError');
const ServiceUnavailableError = require('../errors/ServiceUnavailableError');

const ALLOWED_DATASETS = Object.freeze([
  'forecasts',
  'bom',
  'stock',
  'deliveries',
  'offers',
  'item-units'
]);

function withReason(error, reason) {
  error.reason = reason;
  return error;
}

// AI06: datasets pulled by the AI Planning Service.
class GetPlanningDatasetService {
  static get ALLOWED_DATASETS() {
    return ALLOWED_DATASETS;
  }

  constructor(
    planningScenarioRepository,
    applicationSettings,
    planningExecutionRepository = null,
    bomCalculationRepository = null
  ) {
    this.planningScenarioRepository = planningScenarioRepository;
    this.applicationSettings = applicationSettings;
    this.planningExecutionRepository = planningExecutionRepository;
    this.bomCalculationRepository = bomCalculationRepository;
  }

  // AI01 / AI06: a BOM calculation keeps the datasets built from the actual
  // catalogue and stock when it starts; the planning service reads them by
  // the calculation id. Simulated orders make the data SIMULATED.
  async bomCalculationDataset(key, dataset) {
    if (!this.bomCalculationRepository || !isOpaqueId(key)) {
      return null;
    }

    const calculation = await this.bomCalculationRepository.findById(key);
    const datasets = calculation?.inputs?.planningDatasets;

    if (!datasets) {
      return null;
    }

    const version = crypto
      .createHash('sha256')
      .update(JSON.stringify(datasets))
      .digest('hex');

    return {
      snapshotId: `bom-${calculation.id}-${version.slice(0, 16)}`,
      version,
      source: calculation.inputs.source === 'ACTUAL' ? 'ACTUAL' : 'SIMULATED',
      forecastId: key,
      calculationId: calculation.id,
      data: datasets[dataset === 'item-units' ? 'itemUnits' : dataset] ?? []
    };
  }

  // AI02 / AI06: a forecast execution (WEB07) keeps the datasets built from the
  // actual back-end data when it starts; the planning service reads them by
  // the execution id.
  async executionDataset(key, dataset) {
    if (!this.planningExecutionRepository || !isOpaqueId(key)) {
      return null;
    }

    const execution = await this.planningExecutionRepository.findById(key);
    const datasets = execution?.inputs?.planningDatasets;

    if (!datasets) {
      return null;
    }

    const version = crypto
      .createHash('sha256')
      .update(JSON.stringify(datasets))
      .digest('hex');

    return {
      snapshotId: `execution-${execution.id}-${version.slice(0, 16)}`,
      version,
      source: execution.simulated ? 'SIMULATED' : 'ACTUAL',
      forecastId: key,
      executionId: execution.id,
      data: datasets[dataset === 'item-units' ? 'itemUnits' : dataset] ?? []
    };
  }

  async execute(forecastId, dataset) {
    if (!ALLOWED_DATASETS.includes(dataset)) {
      throw withReason(
        new NotFoundError('Unknown planning dataset'),
        'UNKNOWN_DATASET'
      );
    }

    const fromExecution = await this.executionDataset(forecastId, dataset)
      ?? await this.bomCalculationDataset(forecastId, dataset);

    if (fromExecution) {
      return fromExecution;
    }

    if (!this.applicationSettings.planningDemoEnabled) {
      throw withReason(
        new ServiceUnavailableError('Demo planning data is disabled'),
        'DEMO_DISABLED'
      );
    }

    const scenario =
      await this.planningScenarioRepository.findByForecastId(forecastId);

    if (!scenario) {
      throw withReason(
        new NotFoundError('Forecast scenario not found'),
        'SCENARIO_NOT_FOUND'
      );
    }

    // Same version on every dataset, so the planning service detects a mixed snapshot.
    const version = crypto
      .createHash('sha256')
      .update(JSON.stringify(scenario))
      .digest('hex');

    return {
      snapshotId: `demo-${version.slice(0, 24)}`,
      version,
      source: 'SIMULATED',
      forecastId,
      data: dataset === 'item-units'
        ? scenario.itemUnits ?? []
        : scenario[dataset]
    };
  }
}

module.exports = GetPlanningDatasetService;
