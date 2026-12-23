const AllergenRepository =
    require('../../../application/interfaces/AllergenRepository');

const Allergen =
    require('../../../domain/allergen/Allergen');

const AllergenModel = require('../models/AllergenModel');
const ProductModel = require('../models/ProductModel');

const CASE_INSENSITIVE = { locale: 'en', strength: 2 };

const ConflictError = require('../../../application/errors/ConflictError');
const { isDuplicateKeyError } = require('../duplicateKey');

class MongoAllergenRepository extends AllergenRepository {
    toDomain(document) {
        if (!document) {
            return null;
        }

        return new Allergen({
            code: document._id,
            name: document.name
        });
    }

    isValidId(id) {
        return typeof id === 'string' && id.length > 0;
    }

    async create(allergen) {
        try {
            return this.toDomain(await AllergenModel.create({ _id: allergen.code, name: allergen.name }));
        } catch (error) {
            if (isDuplicateKeyError(error)) {
                throw new ConflictError(
                    `Já existe um alergénio com o código '${allergen.code}' ou o nome '${allergen.name}'.`
                );
            }

            throw error;
        }
    }

    async save(allergen) {
        try {
            const document = await AllergenModel.findByIdAndUpdate(
                allergen.code,
                { $set: { name: allergen.name } },
                { new: true, runValidators: true }
            );

            return this.toDomain(document);
        } catch (error) {
            // The unique index also protects against concurrent requests.
            if (isDuplicateKeyError(error)) {
                throw new ConflictError(
                    `Já existe um alergénio com o nome '${allergen.name}'.`
                );
            }

            throw error;
        }
    }

    async findById(id) {
        if (!this.isValidId(id)) {
            return null;
        }

        const document = await AllergenModel.findById(id);

        return this.toDomain(document);
    }

    async findByName(name) {
        const document = await AllergenModel
            .findOne({ name })
            .collation(CASE_INSENSITIVE);

        return this.toDomain(document);
    }

    async search(name) {
        const filter = name
            ? { name: { $regex: this.escapeRegex(name), $options: 'i' } }
            : {};

        const documents = await AllergenModel.find(filter)
            .sort({ name: 1 })
            .exec();

        return documents.map(document => this.toDomain(document));
    }

    async deleteById(id) {
        if (!this.isValidId(id)) {
            return null;
        }

        return AllergenModel.findByIdAndDelete(id);
    }

    // Products store allergen identifiers as strings in allergenCodes.
    async isReferenced(id) {
        const count = await ProductModel.countDocuments(
            { allergenCodes: String(id) },
            { limit: 1 }
        );

        return count > 0;
    }

    escapeRegex(value) {
        return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
}

module.exports = MongoAllergenRepository;
