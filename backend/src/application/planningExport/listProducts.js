const PAGE_SIZE = 100;

// Reads every product matching the filters, page by page.
async function listProducts(productRepository, filters = {}) {
    const products = [];

    for (let skip = 0; ; skip += PAGE_SIZE) {
        const page = await productRepository.search({
            ...filters,
            skip,
            limit: PAGE_SIZE
        });

        products.push(...page);

        if (page.length < PAGE_SIZE) {
            return products;
        }
    }
}

module.exports = listProducts;
