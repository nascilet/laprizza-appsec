'use strict';

class SharedResourceController {

    constructor({
        getSharedResourcesService,
        getSharedResourceService,
        recordSharedResourceDownloadService,
        uploadSharedResourceService,
        deleteSharedResourceService
    }) {
        this.getSharedResourcesService =
            getSharedResourcesService;

        this.getSharedResourceService =
            getSharedResourceService;

        this.recordSharedResourceDownloadService =
            recordSharedResourceDownloadService;

        this.uploadSharedResourceService =
            uploadSharedResourceService;

        this.deleteSharedResourceService =
            deleteSharedResourceService;

        this.getAll = this.getAll.bind(this);
        this.download = this.download.bind(this);
        this.upload = this.upload.bind(this);
        this.delete = this.delete.bind(this);
    }

    async getAll(req, res, next) {
        try {
            const resources =
                await this.getSharedResourcesService.execute(
                    req.auth.userId
                );

            return res.status(200).json(resources);
        } catch (error) {
            return next(error);
        }
    }

    async download(req, res, next) {
        try {
            const resource =
                await this.getSharedResourceService.execute(
                    req.params.id,
                    req.auth.userId
                );

            return res.download(
                resource.filePath,
                resource.originalName,
                async error => {
                    try {
                        await this.recordSharedResourceDownloadService.execute({
                            actorId: req.auth.userId,
                            resourceId: resource.resourceId,
                            fileName: resource.originalName,
                            outcome: error ? 'failure' : 'success'
                        });
                    } catch (auditError) {
                        console.error(
                            'Failed to audit shared resource download:',
                            auditError.message
                        );
                    }

                    if (error && !res.headersSent) {
                        return next(error);
                    }

                    if (error) {
                        console.error(
                            'Shared resource download failed:',
                            error.message
                        );
                    }
                }
            );
        } catch (error) {
            return next(error);
        }
    }

    async upload(req, res, next) {
        try {
            const resource =
                await this.uploadSharedResourceService.execute(
                    {
                        file: req.file,
                        category: req.body.category
                    },
                    req.auth.userId
                );

            return res.status(201).json(resource);
        } catch (error) {
            return next(error);
        }
    }

    async delete(req, res, next) {
        try {
            const result =
                await this.deleteSharedResourceService.execute(
                    req.params.id,
                    req.auth.userId
                );

            return res.status(200).json(result);
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = SharedResourceController;
