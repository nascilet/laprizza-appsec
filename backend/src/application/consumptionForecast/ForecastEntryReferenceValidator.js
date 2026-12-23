const ValidationError = require('../errors/ValidationError');

function invalid(problems) {
    return new ValidationError(problems[0].message, problems);
}

// WEB07 / domain 4.13: entries refer to known, sellable products; a pizza
// needs a size for which every one of its components is configured (BCK08),
// and other products have no size.
class ForecastEntryReferenceValidator {
    constructor(productRepository, pizzaSizeRepository) {
        this.productRepository = productRepository;
        this.pizzaSizeRepository = pizzaSizeRepository;
    }

    async validate(entries) {
        const products = new Map();
        const sizes = new Map();
        const problems = [];

        const findProduct = async id => {
            if (!products.has(id)) {
                products.set(id, await this.productRepository.findById(id));
            }
            return products.get(id);
        };

        const findSize = async id => {
            if (!sizes.has(id)) {
                sizes.set(id, await this.pizzaSizeRepository.findById(id));
            }
            return sizes.get(id);
        };

        for (const [index, entry] of entries.entries()) {
            const path = `entries[${index}]`;
            const product = await findProduct(entry.productId);

            if (!product) {
                problems.push({
                    path: `${path}.productId`,
                    message: `Produto desconhecido: ${entry.productId}.`
                });
                continue;
            }

            if (product.active === false) {
                problems.push({
                    path: `${path}.productId`,
                    message: `O produto ${product.name} está inativo.`
                });
                continue;
            }

            if (!product.isSellable) {
                problems.push({
                    path: `${path}.productId`,
                    message: `O produto ${product.name} não é vendável e não pode ser previsto.`
                });
                continue;
            }

            if (!product.isPredefinedPizza) {
                if (entry.pizzaSizeCode !== null) {
                    problems.push({
                        path: `${path}.pizzaSizeCode`,
                        message: `O produto ${product.name} não é uma pizza e não admite tamanho.`
                    });
                }
                continue;
            }

            if (entry.pizzaSizeCode === null) {
                problems.push({
                    path: `${path}.pizzaSizeCode`,
                    message: `A pizza ${product.name} requer um tamanho de pizza.`
                });
                continue;
            }

            const size = await findSize(entry.pizzaSizeCode);

            if (!size) {
                problems.push({
                    path: `${path}.pizzaSizeCode`,
                    message: `Tamanho de pizza desconhecido: ${entry.pizzaSizeCode}.`
                });
                continue;
            }

            for (const componentId of product.defaultPizzaConfiguration.components) {
                const component = await findProduct(componentId);

                if (!component?.findComponentSizeConfiguration(entry.pizzaSizeCode)) {
                    problems.push({
                        path: `${path}.pizzaSizeCode`,
                        message: `O tamanho ${size.name} não é aplicável à pizza ${product.name}: ` +
                            `o componente ${component?.name ?? componentId} não está configurado para esse tamanho.`
                    });
                    break;
                }
            }
        }

        if (problems.length > 0) {
            throw invalid(problems);
        }
    }
}

module.exports = ForecastEntryReferenceValidator;
