const mongoose = require('mongoose');

const kitchenConfigurationSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        name: {
            type: String,
            required: [
                true,
                'O nome da configuração da cozinha é obrigatório.'
            ],
            trim: true,
            minlength: [
                1,
                'O nome da configuração não pode estar vazio.'
            ]
        },

        content: {
            type: mongoose.Schema.Types.Mixed,
            required: [
                true,
                'O conteúdo JSON da configuração é obrigatório.'
            ]
        },

        isActive: {
            type: Boolean,
            required: true,
            default: false
        },

        // BCK13: increases with every change of the content (layout and resources).
        revision: {
            type: Number,
            required: true,
            default: 1
        }
    },
    {
        timestamps: true
    }
);

// Use collation strength 2 for case-insensitive name matching.
kitchenConfigurationSchema.index(
    { name: 1 },
    {
        unique: true,
        collation: { locale: 'en', strength: 2 }
    }
);

kitchenConfigurationSchema.index(
    { isActive: 1 },
    {
        unique: true,
        partialFilterExpression: { isActive: true }
    }
);

const KitchenConfigurationModel = mongoose.model(
    'KitchenConfiguration',
    kitchenConfigurationSchema
);

module.exports = KitchenConfigurationModel;
