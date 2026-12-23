class KitchenConfigurationController {

    constructor({
        getKitchenConfigurationsService,
        getKitchenConfigurationService,
        getActiveKitchenConfigurationService,
        createKitchenConfigurationService,
        importKitchenConfigurationService,
        updateKitchenConfigurationService,
        activateKitchenConfigurationService,
        deleteKitchenConfigurationService,
        getKitchenConfigurationRevisionService
    }) {
        this.getKitchenConfigurationsService =
            getKitchenConfigurationsService;

        this.getKitchenConfigurationService =
            getKitchenConfigurationService;

        this.getActiveKitchenConfigurationService =
            getActiveKitchenConfigurationService;

        this.createKitchenConfigurationService =
            createKitchenConfigurationService;

        this.importKitchenConfigurationService =
            importKitchenConfigurationService;

        this.updateKitchenConfigurationService =
            updateKitchenConfigurationService;

        this.activateKitchenConfigurationService =
            activateKitchenConfigurationService;

        this.deleteKitchenConfigurationService =
            deleteKitchenConfigurationService;

        this.getKitchenConfigurationRevisionService =
            getKitchenConfigurationRevisionService;

        this.getRevision = this.getRevision.bind(this);

        this.getAll = this.getAll.bind(this);
        this.getById = this.getById.bind(this);
        this.getActive = this.getActive.bind(this);
        this.create = this.create.bind(this);
        this.import = this.import.bind(this);
        this.update = this.update.bind(this);
        this.activate = this.activate.bind(this);
        this.delete = this.delete.bind(this);
    }

    async getAll(req, res, next) {
        try {
            const configurations =
                await this.getKitchenConfigurationsService.execute();

            return res.status(200).json(configurations);

        } catch (error) {
            return next(error);
        }
    }

    async getById(req, res, next) {
        try {
            const configuration =
                await this.getKitchenConfigurationService.execute(
                    req.params.code
                );

            return res.status(200).json(configuration);

        } catch (error) {
            return next(error);
        }
    }

    async getActive(req, res, next) {
        try {
            const configuration =
                await this.getActiveKitchenConfigurationService.execute();

            return res.status(200).json(configuration);

        } catch (error) {
            return next(error);
        }
    }

    async create(req, res, next) {
        try {
            const configuration =
                await this.createKitchenConfigurationService.execute({
                    name: req.body.name,
                    content: req.body.content
                });

            return res.status(201).json(configuration);

        } catch (error) {
            return next(error);
        }
    }

    async import(req, res, next) {
        try {
            const configuration =
                await this.importKitchenConfigurationService.execute({
                    content: req.body.content
                });

            return res.status(201).json(configuration);

        } catch (error) {
            return next(error);
        }
    }

    async update(req, res, next) {
        try {
            const configuration =
                await this.updateKitchenConfigurationService.execute({
                    code: req.params.code,
                    name: req.body.name,
                    content: req.body.content,
                    // Optional optimistic concurrency: If-Match carries the revision read.
                    expectedRevision: /^\d+$/.test(req.get('If-Match') ?? '')
                        ? Number(req.get('If-Match'))
                        : null
                });

            return res.status(200).json(configuration);

        } catch (error) {
            return next(error);
        }
    }

    async activate(req, res, next) {
        try {
            const configuration =
                await this.activateKitchenConfigurationService.execute(
                    req.params.code
                );

            return res.status(200).json(configuration);

        } catch (error) {
            return next(error);
        }
    }

    async delete(req, res, next) {
        try {
            const result =
                await this.deleteKitchenConfigurationService.execute(
                    req.params.code
                );

            return res.status(200).json(result);

        } catch (error) {
            return next(error);
        }
    }

    async getRevision(req, res, next) {
        try {
            const configuration = await this.getKitchenConfigurationRevisionService.execute(
                req.params.code,
                Number(req.params.revision)
            );

            return res.status(200).json(configuration);
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = KitchenConfigurationController;
