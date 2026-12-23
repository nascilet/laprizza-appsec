'use strict';

const PizzaComponentTypeRepository =
    require('../../../application/interfaces/PizzaComponentTypeRepository');

const ConflictError =
    require('../../../application/errors/ConflictError');

const PizzaComponentType =
    require('../../../domain/pizzaComponentType/PizzaComponentType');

const PizzaComponentTypeModel =
    require('../models/PizzaComponentTypeModel');

const ProductModel =
    require('../models/ProductModel');

const { isDuplicateKeyError } = require('../duplicateKey');

class MongoPizzaComponentTypeRepository
    extends PizzaComponentTypeRepository {

    toDomain(document) {
        if (!document) {
            return null;
        }

        return new PizzaComponentType({
            code: document._id,
            version: document.__v ?? 0,
            name: document.name,
            assemblyOrder: document.assemblyOrder,
            minComponents: document.minComponents,
            maxComponents: document.maxComponents
        });
    }

    async save(type) {
        const data = {
            name: type.name,
            assemblyOrder: type.assemblyOrder,
            minComponents: type.minComponents,
            maxComponents: type.maxComponents
        };

        try {
            // A new type (no version yet) is stored under its code.
            if (type.version === null) {
                const created =
                    await PizzaComponentTypeModel.create({ _id: type.code, ...data });

                return this.toDomain(created);
            }

            if (
                !Number.isSafeInteger(type.version) ||
                type.version < 0
            ) {
                throw new ConflictError(
                    'Component type version is required for update.'
                );
            }

            // Validate the complete future document before
            // performing the atomic database update.
            const candidate = new PizzaComponentTypeModel({
                _id: type.code,
                ...data
            });

            await candidate.validate();

            // Compare-and-swap: applies only if __v is still the version read, and
            // increments it in the same atomic operation.
            const updated =
                await PizzaComponentTypeModel.findOneAndUpdate(
                    {
                        _id: type.code,
                        __v: type.version
                    },
                    {
                        $set: data,
                        $inc: {
                            __v: 1
                        }
                    },
                    {
                        returnDocument: 'after',
                        runValidators: false
                    }
                );

            if (!updated) {
                const exists =
                    await PizzaComponentTypeModel.exists({
                        _id: type.code
                    });

                if (!exists) {
                    return null;
                }

                throw new ConflictError(
                    'Component type was modified concurrently. ' +
                    'Please reload and try again.'
                );
            }

            return this.toDomain(updated);
        } catch (error) {
            if (isDuplicateKeyError(error)) {
                throw new ConflictError(
                    error.keyPattern?._id
                        ? `A pizza component type with the code '${type.code}' already exists.`
                        : 'Assembly order already exists.'
                );
            }

            throw error;
        }
    }

    async findById(id) {
        if (typeof id !== 'string' || !id) {
            return null;
        }

        const document =
            await PizzaComponentTypeModel.findById(id);

        return this.toDomain(document);
    }

    async findByAssemblyOrder(order) {
        const document =
            await PizzaComponentTypeModel.findOne({
                assemblyOrder: order
            });

        return this.toDomain(document);
    }

    async search(name) {
        const filter = name
            ? {
                name: {
                    $regex: this.escapeRegex(name),
                    $options: 'i'
                }
            }
            : {};

        const documents =
            await PizzaComponentTypeModel.find(filter)
                .sort({ assemblyOrder: 1 })
                .exec();

        return documents.map(document =>
            this.toDomain(document)
        );
    }

    async deleteById(id) {
        if (typeof id !== 'string' || !id) {
            return null;
        }

        return PizzaComponentTypeModel.findByIdAndDelete(id);
    }

    async isReferenced(id) {
        const count = await ProductModel.countDocuments({
            pizzaComponentTypeCode: id
        });

        return count > 0;
    }

    async hasPredefinedPizzaCardinalityViolation(
        typeId,
        minComponents,
        maxComponents
    ) {
        const pipeline = [
            {
                $match: {
                    defaultPizzaConfiguration: {
                        $ne: null
                    }
                }
            },
            {
                $lookup: {
                    from: ProductModel.collection.name,
                    localField:
                        'defaultPizzaConfiguration.components',
                    foreignField: '_id',
                    as: 'resolvedComponents'
                }
            },
            {
                $project: {
                    matchingComponentCount: {
                        $size: {
                            $filter: {
                                input: '$resolvedComponents',
                                as: 'component',
                                cond: {
                                    $eq: [
                                        '$$component.pizzaComponentTypeCode',
                                        typeId
                                    ]
                                }
                            }
                        }
                    }
                }
            },
            {
                $match: {
                    $or: [
                        {
                            matchingComponentCount: {
                                $lt: minComponents
                            }
                        },
                        ...(
                            maxComponents === null
                                ? []
                                : [
                                    {
                                        matchingComponentCount: {
                                            $gt: maxComponents
                                        }
                                    }
                                ]
                        )
                    ]
                }
            },
            {
                $limit: 1
            }
        ];

        const violations =
            await ProductModel.aggregate(pipeline);

        return violations.length > 0;
    }

    escapeRegex(value) {
        return String(value).replace(
            /[.*+?^${}()|[\]\\]/g,
            '\\$&'
        );
    }
}

module.exports = MongoPizzaComponentTypeRepository;
