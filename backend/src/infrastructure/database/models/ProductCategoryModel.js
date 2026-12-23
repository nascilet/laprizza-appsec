
const mongoose = require('mongoose');

// _id is the category code (ADR-0024), e.g. "BEVERAGES".
const productCategorySchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        name: {
            type: String,
            required: [true, 'O nome da categoria é obrigatório.'],
            trim: true,
            minlength: [1, 'O nome da categoria não pode estar vazio.']
        },

        description: {
            type: String,
            trim: true,
            default: ''
        },

        forPredefinedPizzas: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true
    }
);

// Nomes únicos sem distinguir maiúsculas e minúsculas.
productCategorySchema.index(
    { name: 1 },
    {
        unique: true,
        collation: { locale: 'en', strength: 2 }
    }
);

const ProductCategoryModel = mongoose.model(
    'ProductCategory',
    productCategorySchema
);

module.exports = ProductCategoryModel;
