// WEB07: product export used to prepare the supplier JSON.
class PlanningExportController {
    constructor({ exportPlanningProductsService }) {
        this.exportPlanningProductsService = exportPlanningProductsService;

        this.exportProducts = this.exportProducts.bind(this);
    }

    async exportProducts(req, res) {
        const document = await this.exportPlanningProductsService.execute();
        const date = document.exportedAt.slice(0, 10);

        return res
            .status(200)
            .attachment(`laprizza-products-${date}.json`)
            .json(document);
    }
}

module.exports = PlanningExportController;
