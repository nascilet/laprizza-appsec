
const { describe, it, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const ProductReferenceValidator = require(
    '../../../src/application/product/ProductReferenceValidator'
);

const ValidationError = require(
    '../../../src/application/errors/ValidationError'
);

describe('ProductReferenceValidator', () => {
    let validator;
    let productCategoryRepository;
    let allergenRepository;
    let pizzaComponentTypeRepository;
    let product;

    beforeEach(() => {
        productCategoryRepository = {
            findById: mock.fn(async () => ({
                code: 'category-1',
                name: 'Ingredients'
            }))
        };

        allergenRepository = {
            findById: mock.fn(async (code) => ({
                code,
                name: 'Gluten'
            }))
        };

        pizzaComponentTypeRepository = {
            findById: mock.fn(async () => ({
                code: 'type-1',
                name: 'Topping'
            }))
        };

        validator = new ProductReferenceValidator({
            productCategoryRepository,
            allergenRepository,
            pizzaComponentTypeRepository
        });

        product = {
            categoryCode: 'category-1',
            allergenCodes: ['allergen-1'],
            pizzaComponentTypeCode: 'type-1'
        };
    });

    describe('Predefined pizza category (domain rule 4.5)', () => {
        it('rejects a predefined pizza in a category not marked for pizzas', async () => {
            await assert.rejects(
                validator.validate({ ...product, pizzaComponentTypeCode: null, isPredefinedPizza: true }),
                error => error instanceof ValidationError &&
                    error.message === 'A predefined pizza must belong to a category marked for predefined pizzas.'
            );
        });

        it('accepts a predefined pizza in a category marked for pizzas', async () => {
            productCategoryRepository.findById = mock.fn(async () => ({
                code: 'category-1',
                name: 'Pizzas',
                forPredefinedPizzas: true
            }));

            const result = await validator.validate({
                ...product,
                pizzaComponentTypeCode: null,
                isPredefinedPizza: true
            });

            assert.equal(result, true);
        });

        it('lets other products use a category marked for pizzas', async () => {
            productCategoryRepository.findById = mock.fn(async () => ({
                code: 'category-1',
                name: 'Pizzas',
                forPredefinedPizzas: true
            }));

            assert.equal(await validator.validate(product), true);
        });
    });

    describe('Product Category validation', () => {
        it('should accept an existing category', async () => {
            const result = await validator.validate(product);

            assert.equal(result, true);
            assert.equal(
                productCategoryRepository.findById.mock.calls.length,
                1
            );
            assert.equal(
                productCategoryRepository.findById.mock.calls[0].arguments[0],
                'category-1'
            );
        });

        it('should reject a non-existing category', async () => {
            productCategoryRepository.findById =
                mock.fn(async () => null);

            await assert.rejects(
                () => validator.validate(product),
                {
                    name: 'ValidationError',
                    message: 'Product category does not exist.'
                }
            );
        });
    });

    describe('Allergen validation', () => {
        it('should accept an existing allergen', async () => {
            const result = await validator.validate(product);

            assert.equal(result, true);
            assert.equal(
                allergenRepository.findById.mock.calls.length,
                1
            );
        });

        it('should reject a non-existing allergen', async () => {
            allergenRepository.findById =
                mock.fn(async () => null);

            await assert.rejects(
                () => validator.validate(product),
                (error) => {
                    assert.ok(error instanceof ValidationError);
                    assert.equal(
                        error.message,
                        'Allergen does not exist: allergen-1'
                    );
                    return true;
                }
            );
        });

        it('should accept a product without allergens', async () => {
            product.allergenCodes = [];

            const result = await validator.validate(product);

            assert.equal(result, true);
            assert.equal(
                allergenRepository.findById.mock.calls.length,
                0
            );
        });

        it('should validate multiple allergens', async () => {
            product.allergenCodes = [
                'allergen-1',
                'allergen-2'
            ];

            const result = await validator.validate(product);

            assert.equal(result, true);
            assert.equal(
                allergenRepository.findById.mock.calls.length,
                2
            );
        });

        it('should reject if one allergen does not exist', async () => {
            product.allergenCodes = [
                'allergen-1',
                'allergen-2'
            ];

            allergenRepository.findById = mock.fn(
                async (id) => {
                    if (id === 'allergen-1') {
                        return { id, name: 'Gluten' };
                    }
                    return null;
                }
            );

            await assert.rejects(
                () => validator.validate(product),
                {
                    message: 'Allergen does not exist: allergen-2'
                }
            );
        });
    });

    describe('Pizza Component Type validation', () => {
        it('should accept an existing component type', async () => {
            const result = await validator.validate(product);

            assert.equal(result, true);
            assert.equal(
                pizzaComponentTypeRepository.findById.mock.calls.length,
                1
            );
        });

        it('should reject a non-existing component type', async () => {
            pizzaComponentTypeRepository.findById =
                mock.fn(async () => null);

            await assert.rejects(
                () => validator.validate(product),
                {
                    message: 'Pizza component type does not exist.'
                }
            );
        });

        it('should accept null component type', async () => {
            product.pizzaComponentTypeCode = null;

            const result = await validator.validate(product);

            assert.equal(result, true);
            assert.equal(
                pizzaComponentTypeRepository.findById.mock.calls.length,
                0
            );
        });

        it('should accept undefined component type', async () => {
            product.pizzaComponentTypeCode = undefined;

            const result = await validator.validate(product);

            assert.equal(result, true);
            assert.equal(
                pizzaComponentTypeRepository.findById.mock.calls.length,
                0
            );
        });
    });

    describe('Complete validation', () => {
        it('should validate all references', async () => {
            const result = await validator.validate(product);

            assert.equal(result, true);

            assert.equal(
                productCategoryRepository.findById.mock.calls.length,
                1
            );

            assert.equal(
                allergenRepository.findById.mock.calls.length,
                1
            );

            assert.equal(
                pizzaComponentTypeRepository.findById.mock.calls.length,
                1
            );
        });

        it('should stop when category is invalid', async () => {
            productCategoryRepository.findById =
                mock.fn(async () => null);

            await assert.rejects(
                () => validator.validate(product),
                ValidationError
            );

            assert.equal(
                allergenRepository.findById.mock.calls.length,
                0
            );

            assert.equal(
                pizzaComponentTypeRepository.findById.mock.calls.length,
                0
            );
        });

        it('should stop when allergen is invalid', async () => {
            allergenRepository.findById =
                mock.fn(async () => null);

            await assert.rejects(
                () => validator.validate(product),
                ValidationError
            );

            assert.equal(
                pizzaComponentTypeRepository.findById.mock.calls.length,
                0
            );
        });
    });
});
