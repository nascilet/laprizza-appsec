'use strict';

// WEB08: what a client may choose to personalize a pizza, read without an
// account. Only active pizza components are offered, each in the sizes it is
// configured for, with its price and allergens. The component types give the
// cardinality the client must respect; the back end validates the order again
// when it is quoted or submitted (BCK12), so this is guidance, not authority.
// Stock is not shown: Sprint 3 assumes sufficient ingredients.
//
// A size is offered only if a valid pizza can be built in it: every component
// type must have at least its minimum number of active components configured
// for that size (a size without any dough, for example, is left out). This is
// about catalogue configuration, not stock.
class GetPizzaBuilderOptionsService {
    constructor({ productRepository, pizzaComponentTypeRepository, pizzaSizeRepository, allergenRepository }) {
        this.productRepository = productRepository;
        this.pizzaComponentTypeRepository = pizzaComponentTypeRepository;
        this.pizzaSizeRepository = pizzaSizeRepository;
        this.allergenRepository = allergenRepository;
    }

    async execute() {
        const [components, types, sizes, allergens] = await Promise.all([
            this.productRepository.search({ isPizzaComponent: true, active: true }),
            this.pizzaComponentTypeRepository.search(),
            this.pizzaSizeRepository.search(),
            this.allergenRepository.search()
        ]);

        const allergensByCode = new Map(allergens.map(allergen => [allergen.code, allergen]));
        const buildableSizes = sizes.filter(size => types.every(type =>
            countComponentsOfTypeInSize(components, type.code, size.code) >= type.minComponents));
        const sizeCodes = new Set(buildableSizes.map(size => size.code));

        return {
            pizzaSizes: buildableSizes.map(size => ({ code: size.code, name: size.name })),
            componentTypes: types
                .map(type => ({
                    code: type.code,
                    name: type.name,
                    assemblyOrder: type.assemblyOrder,
                    minComponents: type.minComponents,
                    maxComponents: type.maxComponents
                }))
                .sort((a, b) => a.assemblyOrder - b.assemblyOrder || a.code.localeCompare(b.code)),
            components: components
                .map(component => ({
                    id: component.id,
                    name: component.name,
                    pizzaComponentTypeCode: component.pizzaComponentTypeCode,
                    allergens: [...new Set(component.allergenCodes)]
                        .map(code => allergensByCode.get(code))
                        .filter(Boolean)
                        .map(allergen => ({ code: allergen.code, name: allergen.name, euCode: allergen.euCode ?? null })),
                    sizes: component.componentSizeConfigurations
                        .filter(configuration => sizeCodes.has(configuration.pizzaSizeCode))
                        .map(configuration => ({ code: configuration.pizzaSizeCode, price: configuration.price }))
                }))
                .filter(component => component.sizes.length > 0)
                .sort((a, b) => a.name.localeCompare(b.name))
        };
    }
}

function countComponentsOfTypeInSize(components, typeCode, sizeCode) {
    return components.filter(component =>
        component.pizzaComponentTypeCode === typeCode &&
        component.componentSizeConfigurations.some(configuration => configuration.pizzaSizeCode === sizeCode)
    ).length;
}

module.exports = GetPizzaBuilderOptionsService;
