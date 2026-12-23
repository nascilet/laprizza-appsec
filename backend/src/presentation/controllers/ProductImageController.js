class ProductImageController {
    constructor({
        uploadProductImageService,
        deleteProductImageService,
        getProductImageService,
        getProductImageThumbnailService = null
    }) {
        this.uploadProductImageService = uploadProductImageService;
        this.deleteProductImageService = deleteProductImageService;
        this.getProductImageService = getProductImageService;
        this.getProductImageThumbnailService = getProductImageThumbnailService;

        this.upload = this.upload.bind(this);
        this.remove = this.remove.bind(this);
        this.get = this.get.bind(this);
        this.thumbnail = this.thumbnail.bind(this);
    }

    async upload(req, res) {
        const result = await this.uploadProductImageService.execute(req.params.id, {
            contentType: req.file.detectedMimeType,
            data: req.file.buffer
        });

        return res.status(200).json(result);
    }

    async remove(req, res) {
        await this.deleteProductImageService.execute(req.params.id);

        return res.status(204).send();
    }

    async get(req, res) {
        return this.send(res, await this.getProductImageService.execute(req.params.id));
    }

    async thumbnail(req, res) {
        return this.send(res, await this.getProductImageThumbnailService.execute(req.params.id));
    }

    send(res, image) {
        // The address changes with each new image (?v=), so it can be cached.
        res.set('Content-Type', image.contentType);
        res.set('Cache-Control', 'public, max-age=31536000, immutable');
        res.set('X-Content-Type-Options', 'nosniff');

        return res.status(200).send(image.data);
    }
}

module.exports = ProductImageController;
