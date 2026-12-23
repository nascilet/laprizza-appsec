class ListProductCategoriesService {
    constructor(productCategoryRepository) {
        this.productCategoryRepository = productCategoryRepository;
    }

    async execute({ name, description } = {}) {
        const filters = {};

        if (name?.trim()) {
            filters.name = name.trim();
        }

        if (description?.trim()) {
            filters.description = description.trim();
        }

        return await this.productCategoryRepository.search(filters);
    }
}

module.exports = ListProductCategoriesService;