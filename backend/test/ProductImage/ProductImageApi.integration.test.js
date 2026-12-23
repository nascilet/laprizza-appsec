const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { createSecurity } = require('../helpers/security');
const UserModel = require('../../src/infrastructure/database/models/UserModel');
const MongoProductImageRepository = require('../../src/infrastructure/database/repositories/MongoProductImageRepository');
const UploadProductImageService = require('../../src/application/productImage/UploadProductImageService');
const DeleteProductImageService = require('../../src/application/productImage/DeleteProductImageService');
const GetProductImageService = require('../../src/application/productImage/GetProductImageService');
const GetProductImageThumbnailService = require('../../src/application/productImage/GetProductImageThumbnailService');
const SharpImageResizer = require('../../src/infrastructure/media/SharpImageResizer');
const sharp = require('sharp');
const ProductImageController = require('../../src/presentation/controllers/ProductImageController');
const createProductImageRoutes = require('../../src/presentation/routes/productImage.routes');
const errorHandler = require('../../src/presentation/middleware/error.middleware');
const { ROLES } = require('../../src/domain/user/Role');

// Smallest valid PNG (1x1 pixel).
const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64'
);

describe('Product images API', () => {
    const productId = '3f1c2b7e-8a4d-4c5e-9f6a-1b2c3d4e5f60';

    let mongoServer;
    let originalJwtSecret;
    let managerToken;
    let staffToken;
    let app;
    let repository;

    const tokenFor = userId =>
        jwt.sign({ sub: userId.toString() }, process.env.JWT_SECRET, { expiresIn: '1h', jwtid: crypto.randomUUID() });

    before(async () => {
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'product-image-api-test-secret';

        mongoServer = await MongoMemoryServer.create();
        await mongoose.connect(mongoServer.getUri());

        const manager = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Manager', email: 'manager-images@example.com', passwordHash: 'x',
            roles: [ROLES.MANAGER], active: true, activatedAt: new Date()
        });
        const staff = await UserModel.create({
            _id: require('node:crypto').randomUUID(),
            name: 'Staff', email: 'staff-images@example.com', passwordHash: 'x',
            roles: [ROLES.STAFF], active: true, activatedAt: new Date()
        });

        managerToken = tokenFor(manager._id);
        staffToken = tokenFor(staff._id);

        const productImageRepository = new MongoProductImageRepository();
        const productRepository = { async findById(id) { return id === productId ? { id, isSellable: true } : null; } };

        const imageResizer = new SharpImageResizer();
        repository = productImageRepository;

        const controller = new ProductImageController({
            uploadProductImageService: new UploadProductImageService(productRepository, productImageRepository, imageResizer),
            deleteProductImageService: new DeleteProductImageService(productImageRepository),
            getProductImageService: new GetProductImageService(productImageRepository),
            getProductImageThumbnailService: new GetProductImageThumbnailService(productImageRepository, imageResizer)
        });

        app = express();
        app.use(express.json());
        app.use('/api', createProductImageRoutes(controller, createSecurity().routeGuards));
        app.use(errorHandler);
    }, { timeout: 120000 });

    after(async () => {
        await mongoose.disconnect();
        await mongoServer?.stop();

        if (originalJwtSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalJwtSecret;
        }
    });

    test('lets a Manager upload an image that anyone can then see', async () => {
        const upload = await request(app)
            .put(`/api/products/${productId}/image`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .attach('image', PNG, { filename: 'cola.png', contentType: 'image/png' });

        assert.equal(upload.status, 200);
        assert.match(upload.body.imageUrl, new RegExp(`^/api/catalogue/products/${productId}/image\\?v=\\d+$`));

        // Public: the catalogue can be consulted without an account.
        const image = await request(app).get(`/api/catalogue/products/${productId}/image`);

        assert.equal(image.status, 200);
        assert.equal(image.headers['content-type'], 'image/png');
        assert.deepEqual(image.body, PNG);
    });

    test('makes a small WebP thumbnail of a large picture, at its own versioned address', async () => {
        const large = await sharp({
            create: { width: 1536, height: 1024, channels: 3, background: { r: 200, g: 80, b: 40 } }
        }).png().toBuffer();

        const upload = await request(app)
            .put(`/api/products/${productId}/image`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .attach('image', large, { filename: 'pizza.png', contentType: 'image/png' });

        assert.equal(upload.status, 200);
        assert.equal(upload.body.thumbnailUrl, upload.body.imageUrl.replace('/image?', '/image/thumbnail?'));

        const thumbnail = await request(app).get(`/api/catalogue/products/${productId}/image/thumbnail`).buffer(true);
        const metadata = await sharp(thumbnail.body).metadata();

        assert.equal(thumbnail.status, 200);
        assert.equal(thumbnail.headers['content-type'], 'image/webp');
        assert.match(thumbnail.headers['cache-control'], /immutable/);
        assert.equal(metadata.width, 480);
        assert.equal(metadata.height, 320);
        assert.ok(thumbnail.body.length < large.length / 5, `${thumbnail.body.length} bytes`);
    });

    test('makes the thumbnail of a picture stored before thumbnails existed, without changing its version', async () => {
        const picture = await sharp({
            create: { width: 900, height: 600, channels: 3, background: { r: 20, g: 120, b: 60 } }
        }).jpeg().toBuffer();
        const saved = await repository.save(productId, { contentType: 'image/jpeg', data: picture });

        const thumbnail = await request(app).get(`/api/catalogue/products/${productId}/image/thumbnail`).buffer(true);

        assert.equal(thumbnail.status, 200);
        assert.equal((await sharp(thumbnail.body).metadata()).width, 480);
        assert.ok(await repository.findThumbnailByProductId(productId), 'thumbnail kept');
        assert.equal((await repository.findVersions([productId])).get(productId).getTime(), saved.updatedAt.getTime());
    });

    test('rejects a file with an image signature that cannot be read', async () => {
        const broken = Buffer.concat([PNG.subarray(0, 16), Buffer.from('garbage that is not a picture')]);

        const response = await request(app)
            .put(`/api/products/${productId}/image`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .attach('image', broken, { filename: 'broken.png', contentType: 'image/png' });

        assert.equal(response.status, 400);
    });

    test('rejects a file that is not an image, whatever its name says', async () => {
        const response = await request(app)
            .put(`/api/products/${productId}/image`)
            .set('Cookie', `laprizza_session=${managerToken}`)
            .attach('image', Buffer.from('not an image'), { filename: 'fake.png', contentType: 'image/png' });

        assert.equal(response.status, 400);
    });

    test('only lets a Manager change the image', async () => {
        const anonymous = await request(app)
            .put(`/api/products/${productId}/image`)
            .attach('image', PNG, { filename: 'cola.png', contentType: 'image/png' });
        const staff = await request(app)
            .delete(`/api/products/${productId}/image`)
            .set('Cookie', `laprizza_session=${staffToken}`);

        assert.equal(anonymous.status, 401);
        assert.equal(staff.status, 403);
    });

    test('returns 404 for an unknown product and after the image is removed', async () => {
        const unknown = await request(app)
            .put('/api/products/9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d/image')
            .set('Cookie', `laprizza_session=${managerToken}`)
            .attach('image', PNG, { filename: 'cola.png', contentType: 'image/png' });

        assert.equal(unknown.status, 404);

        const removed = await request(app)
            .delete(`/api/products/${productId}/image`)
            .set('Cookie', `laprizza_session=${managerToken}`);

        assert.equal(removed.status, 204);

        const missing = await request(app).get(`/api/catalogue/products/${productId}/image`);

        assert.equal(missing.status, 404);
    });
});
