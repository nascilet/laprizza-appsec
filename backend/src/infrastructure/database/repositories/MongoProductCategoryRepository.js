
const ProductCategoryRepository = require('../../../application/interfaces/ProductCategoryRepository');
const ProductCategory = require('../../../domain/productCategory/ProductCategory');

const ProductCategoryModel = require('../models/ProductCategoryModel');
const ProductModel = require('../models/ProductModel');

const { withDuplicateKeyAsConflict } = require('../duplicateKey');

const CATEGORY_NAME_CONFLICT = 'Já existe uma categoria com esse nome.';
const CATEGORY_CONFLICT = 'Já existe uma categoria com esse código ou com esse nome.';

class MongoProductCategoryRepository extends ProductCategoryRepository {
    toDomain(document) {
        if (!document) {
            return null;
        }

        return new ProductCategory({
            code: document._id,
            name: document.name,
            description: document.description,
            forPredefinedPizzas: document.forPredefinedPizzas ?? false
        });
    }

    toDTO(document) {
        if (!document) {
            return null;
        }

        return {
            code: document._id,
            name: document.name,
            description: document.description,
            forPredefinedPizzas: document.forPredefinedPizzas ?? false,
            createdAt: document.createdAt,
            updatedAt: document.updatedAt
        };
    }

    async create(category) {
        const document = await withDuplicateKeyAsConflict(
            () => ProductCategoryModel.create({
                _id: category.code,
                name: category.name,
                description: category.description,
                forPredefinedPizzas: category.forPredefinedPizzas ?? false
            }),
            CATEGORY_CONFLICT
        );

        return this.toDTO(document);
    }

    async findById(id) {
        if (!(typeof id === 'string' && id.length > 0)) {
            return null;
        }

        const document = await ProductCategoryModel.findById(id);

        return this.toDTO(document);
    }

    async search(filters = {}) {
        const query = {};

        if (filters.name) {
            query.name = {
                $regex: this.escapeRegex(filters.name),
                $options: 'i'
            };
        }

        if (filters.description) {
            query.description = {
                $regex: this.escapeRegex(filters.description),
                $options: 'i'
            };
        }

        const documents = await ProductCategoryModel.find(query)
            .sort({ name: 1 })
            .exec();

        return documents.map(document => this.toDTO(document));
    }

    async update(category) {
        if (!(typeof category.code === 'string' && category.code.length > 0)) {
            return null;
        }

        const document = await withDuplicateKeyAsConflict(
            () => ProductCategoryModel.findByIdAndUpdate(
                category.code,
                {
                    $set: {
                        name: category.name,
                        description: category.description,
                        forPredefinedPizzas: category.forPredefinedPizzas
                    }
                },
                {
                    new: true,
                    runValidators: true
                }
            ),
            CATEGORY_NAME_CONFLICT
        );

        return this.toDTO(document);
    }

    async deleteById(id) {
        if (!(typeof id === 'string' && id.length > 0)) {
            return null;
        }

        const document = await ProductCategoryModel.findByIdAndDelete(id);

        return this.toDTO(document);
    }

    async isReferenced(id) {
        const count = await ProductModel.countDocuments({
            categoryCode: id
        });

        return count > 0;
    }

    async hasPredefinedPizzas(id) {
        const count = await ProductModel.countDocuments({
            categoryCode: id,
            defaultPizzaConfiguration: { $ne: null }
        });

        return count > 0;
    }

    escapeRegex(value) {
        return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
}

module.exports = MongoProductCategoryRepository;
