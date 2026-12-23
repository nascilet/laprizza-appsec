// Shared supplier JSON documents in the format documented for WEB07 / AI02.
const FLOUR_ID = '507f1f77bcf86cd799439011';
const MOZZARELLA_ID = '507f1f77bcf86cd799439012';
const OLIVE_OIL_ID = '507f1f77bcf86cd799439013';

function validDocument(overrides = {}) {
    return {
        name: 'Fornecedores Novembro',
        source: 'LLM_ASSISTED',
        suppliers: [
            { id: 'SUP-A', name: 'Moagem do Norte' },
            { id: 'SUP-B' }
        ],
        products: [
            {
                productId: FLOUR_ID,
                // WEB07 demonstration: two offers for one product.
                offers: [
                    { supplierId: 'SUP-A', priceEur: 12, stockUnits: 10, leadTimeDays: 1 },
                    { supplierId: 'SUP-B', priceEur: 10, stockUnits: 10, leadTimeDays: 4, supplyLimit: 50 }
                ]
            },
            {
                productId: MOZZARELLA_ID,
                offers: [
                    { supplierId: 'SUP-B', priceEur: 7.5, stockUnits: 5, leadTimeDays: 2 }
                ]
            },
            // Stays visible as having no configured supplier.
            { productId: OLIVE_OIL_ID, offers: [] }
        ],
        ...overrides
    };
}

module.exports = {
    FLOUR_ID,
    MOZZARELLA_ID,
    OLIVE_OIL_ID,
    validDocument
};
