
const ProductRepository = require(
    '../../../application/interfaces/ProductRepository'
);

const Product = require('../../../domain/product/Product');
const ProductModel = require('../models/ProductModel');

const ValidationError = require(
    '../../../application/errors/ValidationError'
);
const NotFoundError = require(
    '../../../application/errors/NotFoundError'
);
const ConflictError = require(
    '../../../application/errors/ConflictError'
);

const { withDuplicateKeyAsConflict } = require('../duplicateKey');

class MongoProductRepository extends ProductRepository {
    toDomain(document) {
        if (!document) {
            return null;
        }

        const data = document.toObject
            ? document.toObject()
            : document;

        const product = new Product({
            ...data,
            id: String(data._id),
            sellingInformation:
                data.sellingInformation?.price !== undefined
                    ? data.sellingInformation
                    : null,
            stockInformation:
                data.stockInformation?.stockUnits !== undefined
                    ? data.stockInformation
                    : null,
            defaultPizzaConfiguration:
                data.defaultPizzaConfiguration ?? null,
            productionMode: data.productionMode ?? null,
            measurementUnit: data.measurementUnit ?? null,
            recipe:
                data.recipe?.items?.length > 0
                    ? data.recipe
                    : null
        });

        // Infrastructure metadata, not part of the
        // Product domain state or its JSON representation.
        Object.defineProperty(product, 'version', {
            value: data.__v ?? 0,
            enumerable: false,
            writable: false,
            configurable: false
        });

        return product;
    }

    async create(product) {
        const document = await withDuplicateKeyAsConflict(
            () => ProductModel.create({
                _id: product.id,
                ...product.toState(),
                defaultPizzaConfiguration:
                product.defaultPizzaConfiguration
            }),
            'Já existe um produto com este identificador.'
        );

        return this.toDomain(document);
    }

    async findById(id) {
        const document = await ProductModel.findById(id);

        return this.toDomain(document);
    }

    async findByIds(ids) {
        const documents = await ProductModel.find({ _id: { $in: ids } });

        return documents.map(document => this.toDomain(document));
    }

    async update(product, options = {}) {
        const {
            stockTransition = 'none',
            expectedVersion = product.version
        } = options;

        if (
            !['none', 'enable', 'disable'].includes(
                stockTransition
            )
        ) {
            throw new ValidationError(
                'Invalid stock control transition.'
            );
        }

        if (
            expectedVersion !== undefined &&
            (
                !Number.isSafeInteger(expectedVersion) ||
                expectedVersion < 0
            )
        ) {
            throw new ValidationError(
                'Invalid product version.'
            );
        }

        const state = product.toState();

        // Generic product updates must never overwrite
        // the stock quantity managed by BCK09.
        const {
            stockInformation,
            ...otherFields
        } = state;

        const filter = {
            _id: product.id
        };

        // Optimistic locking against the version read by the service.
        if (expectedVersion !== undefined) {
            filter.__v = expectedVersion;
        }

        const update = {
            $set: {
                ...otherFields,
                defaultPizzaConfiguration:
                product.defaultPizzaConfiguration
            },
            $inc: {
                __v: 1
            }
        };

        if (stockTransition === 'enable') {
            if (stockInformation === null) {
                throw new ValidationError(
                    'Initial stock information is required.'
                );
            }

            filter['stockInformation.stockUnits'] = null;

            update.$set.stockInformation =
                stockInformation;
        }

        if (stockTransition === 'disable') {
            if (stockInformation !== null) {
                throw new ValidationError(
                    'Stock information must be null when disabling stock control.'
                );
            }

            filter['stockInformation.stockUnits'] = {
                $exists: true,
                $ne: null
            };

            update.$set.stockInformation = null;
        }

        const document =
            await ProductModel.findOneAndUpdate(
                filter,
                update,
                {
                    returnDocument: 'after',
                    runValidators: true
                }
            );

        if (!document) {
            const exists = await ProductModel.exists({
                _id: product.id
            });

            if (!exists) {
                return null;
            }

            if (expectedVersion !== undefined) {
                const current = await ProductModel.findById(
                    product.id
                ).select('__v');

                if (
                    current &&
                    current.__v !== expectedVersion
                ) {
                    throw new ConflictError(
                        'Product was modified by another operation. Please reload and retry.'
                    );
                }
            }

            throw new ConflictError(
                'Product stock control state changed during the update.'
            );
        }

        return this.toDomain(document);
    }

    async adjustStock(productId, delta) {
        if (
            !Number.isSafeInteger(delta) ||
            delta === 0
        ) {
            throw new ValidationError(
                'Stock adjustment must be a non-zero safe integer.'
            );
        }

        const quantityPath =
            'stockInformation.stockUnits';

        const filter = {
            _id: productId,
            [quantityPath]: {
                $exists: true,
                $ne: null,
                $gte: 0,
                $lte: Number.MAX_SAFE_INTEGER
            }
        };

        if (delta < 0) {
            // Prevent negative stock.
            filter[quantityPath].$gte = -delta;
        } else {
            // Prevent overflow.
            filter[quantityPath].$lte =
                Number.MAX_SAFE_INTEGER - delta;
        }

        // Intentionally does not increment __v.
        // BCK09 uses its own atomic stock conditions.
        const document =
            await ProductModel.findOneAndUpdate(
                filter,
                {
                    $inc: {
                        [quantityPath]: delta
                    }
                },
                {
                    returnDocument: 'after',
                    runValidators: true
                }
            );

        if (document) {
            return this.toDomain(document);
        }

        const current = await ProductModel.findById(
            productId
        );

        if (!current) {
            throw new NotFoundError(
                'Product not found.'
            );
        }

        if (
            current.stockInformation?.stockUnits ===
            undefined ||
            current.stockInformation === null
        ) {
            throw new ValidationError(
                'Product is not stock-controlled.'
            );
        }

        const currentUnits =
            current.stockInformation.stockUnits;

        if (delta < 0 && currentUnits < -delta) {
            throw new ConflictError(
                'Insufficient stock units.'
            );
        }

        if (
            delta > 0 &&
            currentUnits >
            Number.MAX_SAFE_INTEGER - delta
        ) {
            throw new ConflictError(
                'Stock quantity exceeds the maximum safe integer.'
            );
        }

        throw new ConflictError(
            'Stock adjustment could not be completed. Please retry.'
        );
    }

    async search(filters = {}) {
        const query = {};

        if (filters.name) {
            query.name = {
                $regex: String(filters.name).replace(
                    /[.*+?^${}()|[\]\\]/g,
                    '\\$&'
                ),
                $options: 'i'
            };
        }

        if (filters.categoryCode) {
            query.categoryCode = filters.categoryCode;
        }

        if (filters.allergenCode) {
            query.allergenCodes = filters.allergenCode;
        }

        if (filters.pizzaComponentTypeCode) {
            query.pizzaComponentTypeCode =
                filters.pizzaComponentTypeCode;
        }

        for (const key of ['isSellable', 'active']) {
            if (filters[key] !== undefined) {
                query[key] =
                    String(filters[key]) === 'true';
            }
        }

        if (filters.stockControlled !== undefined) {
            const controlled =
                String(filters.stockControlled) === 'true';

            query['stockInformation.stockUnits'] =
                controlled
                    ? { $exists: true, $ne: null }
                    : null;
        }

        if (filters.isPizzaComponent !== undefined) {
            const component =
                String(filters.isPizzaComponent) === 'true';

            if (!component) {
                query.pizzaComponentTypeCode = null;
            } else if (!filters.pizzaComponentTypeCode) {
                query.pizzaComponentTypeCode = {
                    $exists: true,
                    $nin: [null, '']
                };
            }
        }

        if (filters.isPredefinedPizza !== undefined) {
            query.defaultPizzaConfiguration =
                String(filters.isPredefinedPizza) === 'true'
                    ? { $ne: null }
                    : null;
        }

        const skip = filters.skip === undefined
            ? 0
            : Number(filters.skip);

        const limit = filters.limit === undefined
            ? 50
            : Number(filters.limit);

        const documents = await ProductModel.find(query)
            .sort({ name: 1, _id: 1 })
            .skip(skip)
            .limit(limit)
            .exec();

        return documents.map(
            document => this.toDomain(document)
        );
    }

    async isUsedInDefaultPizzaConfiguration(productId) {
        const count = await ProductModel.countDocuments(
            {
                'defaultPizzaConfiguration.components':
                productId
            },
            { limit: 1 }
        );

        return count > 0;
    }

    async isUsedInRecipe(productId) {
        const count = await ProductModel.countDocuments(
            { 'recipe.items.productId': productId },
            { limit: 1 }
        );

        return count > 0;
    }
}

module.exports = MongoProductRepository;
