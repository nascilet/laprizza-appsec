const calculatePizzaPrice = require('../../domain/product/calculatePizzaPrice');

const AVAILABILITY = Object.freeze({
    AVAILABLE: 'AVAILABLE',
    PARTIALLY_AVAILABLE: 'PARTIALLY_AVAILABLE',
    UNAVAILABLE: 'UNAVAILABLE'
});

// Entries are derived on every request, so they always reflect the current products.
class CatalogueEntryAssembler {
    constructor({
                    productRepository,
                    productCategoryRepository,
                    allergenRepository,
                    pizzaSizeRepository,
                    pizzaComponentTypeRepository,
                    getDefaultPizzaConfigurationService,
                    getAvailablePizzaSizesService,
                    // Optional: the picture of each product, when it has one.
                    productImageUrlService = null
                }) {
        this.productRepository = productRepository;
        this.productCategoryRepository = productCategoryRepository;
        this.allergenRepository = allergenRepository;
        this.pizzaSizeRepository = pizzaSizeRepository;
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
        this.getDefaultPizzaConfigurationService = getDefaultPizzaConfigurationService;
        this.getAvailablePizzaSizesService = getAvailablePizzaSizesService;
        this.productImageUrlService = productImageUrlService;
    }

    async assemble(product) {
        const [entry] = await this.assembleAll([product]);

        return entry;
    }

    // Everything the entries need is loaded once, so the number of queries
    // does not grow with the number of products.
    async assembleAll(products) {
        if (products.length === 0) {
            return [];
        }

        const data = await this.load(products);

        return products.map(product => this.toEntry(product, data));
    }

    async load(products) {
        const componentIds = new Set(products.flatMap(product =>
            product.isPredefinedPizza
                ? product.defaultPizzaConfiguration.components
                : []
        ));

        const [
            components,
            categories,
            allergens,
            pizzaSizes,
            componentTypes,
            imageUrls
        ] = await Promise.all([
            componentIds.size > 0
                ? this.productRepository.findByIds([...componentIds])
                : [],
            this.productCategoryRepository.search(),
            this.allergenRepository.search(),
            this.pizzaSizeRepository.search(),
            this.pizzaComponentTypeRepository.search(),
            this.findImageUrls(products)
        ]);

        return {
            componentsById: new Map(components.map(component => [component.id, component])),
            categoriesByCode: new Map(categories.map(category => [category.code, category])),
            allergensByCode: new Map(allergens.map(allergen => [allergen.code, allergen])),
            pizzaSizes,
            componentTypes,
            imageUrls
        };
    }

    toEntry(product, data) {
        const category = data.categoriesByCode.get(product.categoryCode);

        const entry = {
            id: product.id,
            name: product.name,
            description: product.description,
            category: category
                ? { code: category.code, name: category.name }
                : null,
            isPredefinedPizza: product.isPredefinedPizza,
            imageUrl: data.imageUrls.get(product.id)?.imageUrl ?? null,
            thumbnailUrl: data.imageUrls.get(product.id)?.thumbnailUrl ?? null
        };

        if (!product.isPredefinedPizza) {
            return {
                ...entry,
                price: product.sellingInformation.price,
                allergens: this.toAllergens(product.allergenCodes, data)
            };
        }

        return {
            ...entry,
            ...this.toPredefinedPizzaEntry(product, data)
        };
    }

    toPredefinedPizzaEntry(product, data) {
        const components = product.defaultPizzaConfiguration.components
            .map(id => data.componentsById.get(id))
            .filter(Boolean);

        const defaultConfiguration =
            this.getDefaultPizzaConfigurationService.describe(
                product,
                data.componentsById,
                data.componentTypes
            );

        const { availablePizzaSizes } =
            this.getAvailablePizzaSizesService.evaluate(
                product,
                data.componentsById,
                data.pizzaSizes
            );

        // A pizza unavailable in some or all sizes stays in the catalogue.
        const availableSizeIds =
            new Set(availablePizzaSizes.map(pizzaSize => pizzaSize.code));

        const unavailablePizzaSizes = data.pizzaSizes
            .filter(pizzaSize => !availableSizeIds.has(pizzaSize.code));

        // The allergens of a pizza are derived from its components.
        const allergenCodes = [
            ...product.allergenCodes,
            ...components.flatMap(component => component.allergenCodes)
        ];

        return {
            // The price of a pizza depends on the pizza size.
            price: null,
            allergens: this.toAllergens(allergenCodes, data),
            availability: this.determineAvailability(
                availablePizzaSizes.length,
                unavailablePizzaSizes.length
            ),
            defaultConfiguration: defaultConfiguration.components.map(
                component => ({
                    productId: component.productId,
                    name: component.name,
                    pizzaComponentType:
                        component.pizzaComponentType?.name ?? null
                })
            ),
            availableSizes: availablePizzaSizes.map(pizzaSize => ({
                code: pizzaSize.code,
                name: pizzaSize.name,
                price: calculatePizzaPrice(components, pizzaSize.code)
            })),
            unavailableSizes: unavailablePizzaSizes.map(pizzaSize => ({
                code: pizzaSize.code,
                name: pizzaSize.name
            }))
        };
    }

    async findImageUrls(products) {
        if (!this.productImageUrlService) {
            return new Map();
        }

        const withImages = await this.productImageUrlService.attach(
            products.map(({ id }) => ({ id }))
        );

        return new Map(withImages.map(({ id, imageUrl, thumbnailUrl }) => [id, { imageUrl, thumbnailUrl }]));
    }

    determineAvailability(availableCount, unavailableCount) {
        if (availableCount === 0) {
            return AVAILABILITY.UNAVAILABLE;
        }

        return unavailableCount === 0
            ? AVAILABILITY.AVAILABLE
            : AVAILABILITY.PARTIALLY_AVAILABLE;
    }

    toAllergens(allergenCodes, { allergensByCode }) {
        return [...new Set(allergenCodes)]
            .map(code => allergensByCode.get(code))
            .filter(Boolean)
            .map(allergen => ({
                code: allergen.code,
                name: allergen.name,
                euCode: allergen.euCode
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }
}

module.exports = CatalogueEntryAssembler;