const PizzaSizeRepository =
    require('../../../application/interfaces/PizzaSizeRepository');

const ConflictError =
    require('../../../application/errors/ConflictError');

const PizzaSize =
    require('../../../domain/pizzaSize/PizzaSize');

const PizzaSizeModel = require('../models/PizzaSizeModel');
const ProductModel = require('../models/ProductModel');

const CASE_INSENSITIVE = { locale: 'en', strength: 2 };

const { isDuplicateKeyError } = require('../duplicateKey');

class MongoPizzaSizeRepository extends PizzaSizeRepository {
    toDomain(document) {
        if (!document) {
            return null;
        }

        return new PizzaSize({
            code: document._id,
            name: document.name
        });
    }

    isValidId(id) {
        return typeof id === 'string' && id.length > 0;
    }

    async create(pizzaSize) {
        try {
            return this.toDomain(await PizzaSizeModel.create({ _id: pizzaSize.code, name: pizzaSize.name }));
        } catch (error) {
            if (isDuplicateKeyError(error)) {
                throw new ConflictError(
                    `Já existe um tamanho de pizza com o código '${pizzaSize.code}' ou o nome '${pizzaSize.name}'.`
                );
            }

            throw error;
        }
    }

    async save(pizzaSize) {
        try {
            const document = await PizzaSizeModel.findByIdAndUpdate(
                pizzaSize.code,
                { $set: { name: pizzaSize.name } },
                { returnDocument: 'after', runValidators: true }
            );

            return this.toDomain(document);
        } catch (error) {
            // The unique index also protects against concurrent requests.
            if (isDuplicateKeyError(error)) {
                throw new ConflictError(
                    `Já existe um tamanho de pizza com o nome '${pizzaSize.name}'.`
                );
            }

            throw error;
        }
    }

    async findById(id) {
        if (!this.isValidId(id)) {
            return null;
        }

        const document = await PizzaSizeModel.findById(id);

        return this.toDomain(document);
    }

    async findByName(name) {
        const document = await PizzaSizeModel
            .findOne({ name })
            .collation(CASE_INSENSITIVE);

        return this.toDomain(document);
    }

    async search(name) {
        const filter = name
            ? { name: { $regex: this.escapeRegex(name), $options: 'i' } }
            : {};

        const documents = await PizzaSizeModel.find(filter)
            .sort({ name: 1 })
            .exec();

        return documents.map(document => this.toDomain(document));
    }

    async deleteById(id) {
        if (!this.isValidId(id)) {
            return null;
        }

        return PizzaSizeModel.findByIdAndDelete(id);
    }

    async isReferenced(id) {
        const count = await ProductModel.collection.countDocuments(
            { 'componentSizeConfigurations.pizzaSizeCode': id },
            { limit: 1 }
        );

        return count > 0;
    }

    escapeRegex(value) {
        return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
}

module.exports = MongoPizzaSizeRepository;