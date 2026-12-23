
class ProductController {
    constructor({
        createProductService,
        updateProductService,
        getProductByIdService,
        searchProductsService,
        activateProductService,
        deactivateProductService,
        // Optional: adds the image address to the products sent back.
        productImageUrlService = null
    }) {
        this.createProductService = createProductService;
        this.updateProductService = updateProductService;
        this.getProductByIdService = getProductByIdService;
        this.searchProductsService = searchProductsService;
        this.activateProductService = activateProductService;
        this.deactivateProductService = deactivateProductService;
        this.productImageUrlService = productImageUrlService;

        this.create = this.create.bind(this);
        this.update = this.update.bind(this);
        this.getById = this.getById.bind(this);
        this.list = this.list.bind(this);
        this.activate = this.activate.bind(this);
        this.deactivate = this.deactivate.bind(this);
    }

    async toResponse(product) {
        const json = product.toJSON();

        return this.productImageUrlService
            ? this.productImageUrlService.attachOne(json)
            : json;
    }

    async create(req, res) {
        const product =
            await this.createProductService.execute(req.body);

        return res.status(201).json(await this.toResponse(product));
    }

    async list(req, res) {
        const products =
            await this.searchProductsService.execute(req.query);

        const json = products.map(product => product.toJSON());

        return res.status(200).json(
            this.productImageUrlService
                ? await this.productImageUrlService.attach(json)
                : json
        );
    }

    async getById(req, res) {
        const product =
            await this.getProductByIdService.execute(req.params.id);

        return res.status(200).json(await this.toResponse(product));
    }

    async update(req, res) {
        const product =
            await this.updateProductService.execute(
                req.params.id,
                req.body
            );

        return res.status(200).json(await this.toResponse(product));
    }

    async activate(req, res) {
        const product =
            await this.activateProductService.execute(
                req.params.id
            );

        return res.status(200).json(await this.toResponse(product));
    }

    async deactivate(req, res) {
        const product =
            await this.deactivateProductService.execute(
                req.params.id
            );

        return res.status(200).json(await this.toResponse(product));
    }
}

module.exports = ProductController;
