class ProductCategoryController {
    constructor({
        createProductCategoryService,
        listProductCategoriesService,
        getProductCategoryByIdService,
        updateProductCategoryService,
        deleteProductCategoryService
    }) {
        this.createProductCategoryService = createProductCategoryService;
        this.listProductCategoriesService = listProductCategoriesService;
        this.getProductCategoryByIdService = getProductCategoryByIdService;
        this.updateProductCategoryService = updateProductCategoryService;
        this.deleteProductCategoryService = deleteProductCategoryService;

        this.create = this.create.bind(this);
        this.list = this.list.bind(this);
        this.getById = this.getById.bind(this);
        this.update = this.update.bind(this);
        this.delete = this.delete.bind(this);
    }

    async create(req, res, next) {
        try {
            const category =
                await this.createProductCategoryService.execute(req.body);

            return res.status(201).json(category);
        } catch (error) {
            return next(error);
        }
    }

    async list(req, res, next) {
        try {
            const categories =
                await this.listProductCategoriesService.execute({
                    name: req.query.name,
                    description: req.query.description
                });

            return res.status(200).json({
                count: categories.length,
                categories
            });
        } catch (error) {
            return next(error);
        }
    }

    async getById(req, res, next) {
        try {
            const category =
                await this.getProductCategoryByIdService.execute(
                    req.params.code
                );

            return res.status(200).json(category);
        } catch (error) {
            return next(error);
        }
    }

    async update(req, res, next) {
        try {
            const category =
                await this.updateProductCategoryService.execute(
                    req.params.code,
                    req.body
                );

            return res.status(200).json(category);
        } catch (error) {
            return next(error);
        }
    }

    async delete(req, res, next) {
        try {
            await this.deleteProductCategoryService.execute(
                req.params.code
            );

            return res.status(204).send();
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = ProductCategoryController;