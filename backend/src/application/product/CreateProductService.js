const { randomUUID } = require('node:crypto');
const Product = require('../../domain/product/Product');
const ValidationError = require('../errors/ValidationError');

class CreateProductService {
    constructor(
        productRepository,
        productReferenceValidator,
        generateId = randomUUID
    ) {
        this.productRepository = productRepository;
        this.productReferenceValidator = productReferenceValidator;
        this.generateId = generateId;
    }

    async execute(data) {
        if (
            !data ||
            typeof data !== 'object' ||
            Array.isArray(data)
        ) {
            throw new ValidationError('Invalid product data.');
        }

        const allowedFields = [
            'name',
            'description',
            'categoryCode',
            'allergenCodes',
            'isSellable',
            'sellingInformation',
            'stockInformation',
            'pizzaComponentTypeCode',
            'productionMode',
            'recipe',
            'measurementUnit'
        ];

        for (const field of Object.keys(data)) {
            if (!allowedFields.includes(field)) {
                throw new ValidationError(
                    `Unsupported product field: ${field}`
                );
            }
        }

        const product = new Product({
            ...data,
            id: this.generateId()
        });

        await this.productReferenceValidator.validate(product);

        return this.productRepository.create(product);
    }
}

module.exports = CreateProductService;