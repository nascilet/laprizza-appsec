const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const UploadProductImageService = require('../../src/application/productImage/UploadProductImageService');
const DeleteProductImageService = require('../../src/application/productImage/DeleteProductImageService');
const GetProductImageService = require('../../src/application/productImage/GetProductImageService');
const ProductImageUrlService = require('../../src/application/productImage/ProductImageUrlService');
const GetProductImageThumbnailService = require('../../src/application/productImage/GetProductImageThumbnailService');

const UPDATED_AT = new Date('2026-11-20T10:00:00Z');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

function imageRepository(images = new Map()) {
    return {
        async save(productId, image) {
            images.set(productId, { ...image, productId, updatedAt: UPDATED_AT });
            return { productId, contentType: image.contentType, updatedAt: UPDATED_AT };
        },
        async findByProductId(productId) {
            return images.get(productId) ?? null;
        },
        async findThumbnailByProductId(productId) {
            const image = images.get(productId);
            return image?.thumbnail ? { ...image.thumbnail, productId, updatedAt: image.updatedAt } : null;
        },
        async saveThumbnail(productId, thumbnail) {
            images.set(productId, { ...images.get(productId), thumbnail });
        },
        async findVersions(productIds) {
            return new Map(productIds.filter(id => images.has(id)).map(id => [id, UPDATED_AT]));
        },
        async deleteByProductId(productId) {
            return images.delete(productId);
        }
    };
}

const productRepository = {
    async findById(id) {
        if (id === 'product-1') return { id, isSellable: true };
        if (id === 'ingredient-1') return { id, isSellable: false };
        return null;
    }
};

describe('Product images', () => {
    test('saves the image of an existing product and returns its versioned address', async () => {
        const images = new Map();
        const service = new UploadProductImageService(productRepository, imageRepository(images));

        const result = await service.execute('product-1', { contentType: 'image/png', data: PNG });

        assert.deepStrictEqual(result, {
            productId: 'product-1',
            imageUrl: `/api/catalogue/products/product-1/image?v=${UPDATED_AT.getTime()}`,
            thumbnailUrl: `/api/catalogue/products/product-1/image/thumbnail?v=${UPDATED_AT.getTime()}`
        });
        assert.equal(images.get('product-1').contentType, 'image/png');
    });

    test('rejects an image for a product that does not exist', async () => {
        const service = new UploadProductImageService(productRepository, imageRepository());

        await assert.rejects(
            service.execute('missing', { contentType: 'image/png', data: PNG }),
            { name: 'NotFoundError' }
        );
    });

    test('rejects an image for a product that is not sellable', async () => {
        const images = new Map();
        const service = new UploadProductImageService(productRepository, imageRepository(images));

        await assert.rejects(
            service.execute('ingredient-1', { contentType: 'image/png', data: PNG }),
            { name: 'ValidationError', message: 'Only sellable products can have an image.' }
        );
        assert.equal(images.size, 0);
    });

    test('rejects files that are not PNG, JPEG or WebP images', async () => {
        const service = new UploadProductImageService(productRepository, imageRepository());

        await assert.rejects(
            service.execute('product-1', { contentType: 'application/pdf', data: PNG }),
            { name: 'ValidationError' }
        );
    });

    test('returns and removes an image, and reports a missing one', async () => {
        const repository = imageRepository(new Map([
            ['product-1', { productId: 'product-1', contentType: 'image/png', data: PNG, updatedAt: UPDATED_AT }]
        ]));

        const image = await new GetProductImageService(repository).execute('product-1');
        assert.equal(image.contentType, 'image/png');

        await new DeleteProductImageService(repository).execute('product-1');

        await assert.rejects(new GetProductImageService(repository).execute('product-1'), { name: 'NotFoundError' });
        await assert.rejects(new DeleteProductImageService(repository).execute('product-1'), { name: 'NotFoundError' });
    });

    test('adds the image address only to the products that have one', async () => {
        const repository = imageRepository(new Map([
            ['product-1', { productId: 'product-1', contentType: 'image/png', data: PNG, updatedAt: UPDATED_AT }]
        ]));

        const products = await new ProductImageUrlService(repository).attach([
            { id: 'product-1', name: 'Cola' },
            { id: 'product-2', name: 'Water' }
        ]);

        assert.equal(products[0].imageUrl, `/api/catalogue/products/product-1/image?v=${UPDATED_AT.getTime()}`);
        assert.equal(products[0].thumbnailUrl, `/api/catalogue/products/product-1/image/thumbnail?v=${UPDATED_AT.getTime()}`);
        assert.equal(products[1].imageUrl, null);
        assert.equal(products[1].thumbnailUrl, null);
    });

    test('hides the image of a product that is no longer sellable', async () => {
        const repository = imageRepository(new Map([
            ['product-1', { productId: 'product-1', contentType: 'image/png', data: PNG, updatedAt: UPDATED_AT }]
        ]));

        const [product] = await new ProductImageUrlService(repository).attach([
            { id: 'product-1', name: 'Ham', isSellable: false }
        ]);

        assert.equal(product.imageUrl, null);
        assert.equal(product.thumbnailUrl, null);
    });

    // WEB08: thumbnails keep lists light.
    const THUMB = { contentType: 'image/webp', data: Buffer.from('thumb') };
    const resizer = {
        widths: [],
        async thumbnail(data, { width }) {
            this.widths.push(width);
            return THUMB;
        }
    };
    const failingResizer = { async thumbnail() { throw new Error('unreadable'); } };

    test('makes the thumbnail when the image is uploaded', async () => {
        const images = new Map();
        const service = new UploadProductImageService(productRepository, imageRepository(images), resizer);

        await service.execute('product-1', { contentType: 'image/png', data: PNG });

        assert.deepEqual(images.get('product-1').thumbnail, THUMB);
        assert.equal(resizer.widths.at(-1), 480);
    });

    test('refuses an upload that looks like an image but cannot be read', async () => {
        const images = new Map();
        const service = new UploadProductImageService(productRepository, imageRepository(images), failingResizer);

        await assert.rejects(
            service.execute('product-1', { contentType: 'image/png', data: PNG }),
            { name: 'ValidationError', message: 'The image could not be read.' }
        );
        assert.equal(images.size, 0);
    });

    test('makes and keeps the thumbnail of an image stored before thumbnails existed', async () => {
        const images = new Map([
            ['product-1', { productId: 'product-1', contentType: 'image/png', data: PNG, updatedAt: UPDATED_AT }]
        ]);
        const service = new GetProductImageThumbnailService(imageRepository(images), resizer);

        const thumbnail = await service.execute('product-1');

        assert.equal(thumbnail.contentType, 'image/webp');
        assert.deepEqual(images.get('product-1').thumbnail, THUMB);

        const calls = resizer.widths.length;
        await service.execute('product-1');
        assert.equal(resizer.widths.length, calls, 'the stored thumbnail is reused');
    });

    test('falls back to the full image when no thumbnail can be made, and reports a missing image', async () => {
        const images = new Map([
            ['product-1', { productId: 'product-1', contentType: 'image/png', data: PNG, updatedAt: UPDATED_AT }]
        ]);
        const service = new GetProductImageThumbnailService(imageRepository(images), failingResizer);

        assert.equal((await service.execute('product-1')).contentType, 'image/png');
        await assert.rejects(service.execute('missing'), { name: 'NotFoundError' });
    });
});
