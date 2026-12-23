
class StockController {
    constructor({
        getProductStockService,
        searchStockService,
        increaseStockService,
        decreaseStockService
    }) {
        this.getProductStockService = getProductStockService;
        this.searchStockService = searchStockService;
        this.increaseStockService = increaseStockService;
        this.decreaseStockService = decreaseStockService;

        this.getById = this.getById.bind(this);
        this.list = this.list.bind(this);
        this.increase = this.increase.bind(this);
        this.decrease = this.decrease.bind(this);
    }

    async getById(req, res) {
        const stock =
            await this.getProductStockService.execute(
                req.params.productId
            );

        return res.status(200).json(stock);
    }

    async list(req, res) {
        const stock =
            await this.searchStockService.execute(
                req.query
            );

        return res.status(200).json(stock);
    }

    async increase(req, res) {
        const stock =
            await this.increaseStockService.execute(
                req.params.productId,
                req.body.quantity
            );

        return res.status(200).json(stock);
    }

    async decrease(req, res) {
        const stock =
            await this.decreaseStockService.execute(
                req.params.productId,
                req.body.quantity
            );

        return res.status(200).json(stock);
    }
}

module.exports = StockController;
