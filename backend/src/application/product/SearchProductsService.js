
const ValidationError = require('../errors/ValidationError');

class SearchProductsService {
    constructor(productRepository) {
        this.productRepository = productRepository;
    }

    async execute(filters = {}) {
        if (
            !filters ||
            typeof filters !== 'object' ||
            Array.isArray(filters)
        ) {
            throw new ValidationError('Invalid product filters.');
        }

        const allowedFilters = [
            'name',
            'categoryCode',
            'allergenCode',
            'pizzaComponentTypeCode',
            'isSellable',
            'stockControlled',
            'isPizzaComponent',
            'isPredefinedPizza',
            'active',
            'limit',
            'skip'
        ];

        for (const key of Object.keys(filters)) {
            if (!allowedFilters.includes(key)) {
                throw new ValidationError(
                    `Unsupported product filter: ${key}`
                );
            }
        }

        const booleanFilters = [
            'isSellable',
            'stockControlled',
            'isPizzaComponent',
            'isPredefinedPizza',
            'active'
        ];

        for (const key of booleanFilters) {
            if (
                filters[key] !== undefined &&
                ![true, false, 'true', 'false'].includes(filters[key])
            ) {
                throw new ValidationError(
                    `Invalid boolean filter: ${key}`
                );
            }
        }

        const textFilters = [
            'name',
            'categoryCode',
            'allergenCode',
            'pizzaComponentTypeCode'
        ];

        for (const key of textFilters) {
            if (
                filters[key] !== undefined &&
                (
                    typeof filters[key] !== 'string' ||
                    !filters[key].trim()
                )
            ) {
                throw new ValidationError(
                    `Invalid product filter: ${key}`
                );
            }
        }

        if (filters.limit !== undefined) {
            const limit = String(filters.limit);

            if (
                !/^\d+$/.test(limit) ||
                Number(limit) < 1 ||
                Number(limit) > 100
            ) {
                throw new ValidationError(
                    'Invalid pagination value: limit'
                );
            }
        }

        if (filters.skip !== undefined) {
            const skip = String(filters.skip);

            if (
                !/^\d+$/.test(skip) ||
                !Number.isSafeInteger(Number(skip))
            ) {
                throw new ValidationError(
                    'Invalid pagination value: skip'
                );
            }
        }

        if (
            filters.pizzaComponentTypeCode !== undefined &&
            String(filters.isPizzaComponent) === 'false'
        ) {
            throw new ValidationError(
                'Conflicting pizza component filters.'
            );
        }

        return this.productRepository.search(filters);
    }
}

module.exports = SearchProductsService;
