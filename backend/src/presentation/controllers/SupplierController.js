class SupplierController {
    constructor({
        createSupplierService,
        getSupplierService,
        searchSuppliersService,
        updateSupplierService,
        deleteSupplierService
    }) {
        this.createSupplierService = createSupplierService;
        this.getSupplierService = getSupplierService;
        this.searchSuppliersService = searchSuppliersService;
        this.updateSupplierService = updateSupplierService;
        this.deleteSupplierService = deleteSupplierService;

        this.create = this.create.bind(this);
        this.list = this.list.bind(this);
        this.getById = this.getById.bind(this);
        this.update = this.update.bind(this);
        this.delete = this.delete.bind(this);
    }

    async create(req, res) {
        const supplier = await this.createSupplierService.execute(req.body);

        return res
            .status(201)
            .location(`/api/suppliers/${encodeURIComponent(supplier.id)}`)
            .json(supplier.toJSON());
    }

    async list(req, res) {
        const suppliers = await this.searchSuppliersService.execute({
            text: req.query.text
        });

        return res.status(200).json({
            count: suppliers.length,
            suppliers: suppliers.map(supplier => supplier.toJSON())
        });
    }

    async getById(req, res) {
        const supplier = await this.getSupplierService.execute(req.params.id);

        return res.status(200).json(supplier.toJSON());
    }

    async update(req, res) {
        const supplier = await this.updateSupplierService.execute(req.params.id, req.body);

        return res.status(200).json(supplier.toJSON());
    }

    async delete(req, res) {
        await this.deleteSupplierService.execute(req.params.id);

        return res.status(204).send();
    }
}

module.exports = SupplierController;
