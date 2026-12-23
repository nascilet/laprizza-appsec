const GetPlanningDatasetService = require(
  '../../application/planning/GetPlanningDatasetService'
);
const { isOpaqueId } = require('../../domain/shared/identity');
const NotFoundError = require('../../application/errors/NotFoundError');
const ServiceUnavailableError = require('../../application/errors/ServiceUnavailableError');

const STATUS_BY_ERROR = [
  [NotFoundError, 404],
  [ServiceUnavailableError, 503]
];

class PlanningDatasetController {
  constructor({
    getPlanningDatasetService,
    getSupplierScenarioPlanningOffersService
  }) {
    this.getPlanningDatasetService = getPlanningDatasetService;
    this.getSupplierScenarioPlanningOffersService =
      getSupplierScenarioPlanningOffersService;

    this.getDataset = this.getDataset.bind(this);
    this.getSupplierScenarioOffers = this.getSupplierScenarioOffers.bind(this);
  }

  async getSupplierScenarioOffers(req, res) {
    const { id } = req.params;

    if (!isOpaqueId(id)) {
      return res.status(400).json({
        code: 'INVALID_INPUT',
        message: 'supplier scenario id is invalid'
      });
    }

    try {
      return res.json(
        await this.getSupplierScenarioPlanningOffersService.execute(id)
      );
    } catch (error) {
      if (!(error instanceof NotFoundError)) {
        throw error;
      }

      return res.status(404).json({
        code: error.reason,
        message: error.message
      });
    }
  }

  async getDataset(req, res) {
    const { dataset } = req.params;
    const { forecastId } = req.query;

    if (!GetPlanningDatasetService.ALLOWED_DATASETS.includes(dataset)) {
      return res.status(404).json({
        code: 'UNKNOWN_DATASET',
        message: 'Unknown planning dataset'
      });
    }

    if (typeof forecastId !== 'string' || !forecastId.trim()) {
      return res.status(400).json({
        code: 'INVALID_INPUT',
        message: 'forecastId is required'
      });
    }

    try {
      return res.json(
        await this.getPlanningDatasetService.execute(forecastId, dataset)
      );
    } catch (error) {
      // AI06 contract: machine-readable code for the AI Planning Service.
      const status = STATUS_BY_ERROR.find(([Type]) => error instanceof Type)?.[1];

      if (!status) {
        throw error;
      }

      return res.status(status).json({
        code: error.reason,
        message: error.message
      });
    }
  }
}

module.exports = PlanningDatasetController;
