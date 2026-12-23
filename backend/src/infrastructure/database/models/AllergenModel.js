const mongoose = require('mongoose');

// _id is the allergen code (ADR-0024), e.g. "GLUTEN".
const allergenSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        name: {
            type: String,
            required: [true, 'O nome do alergénio é obrigatório.'],
            trim: true,
            maxlength: [
                100,
                'O nome do alergénio não pode ter mais de 100 caracteres.'
            ]
        }
    },
    {
        timestamps: true
    }
);

allergenSchema.index(
    { name: 1 },
    {
        unique: true,
        collation: { locale: 'en', strength: 2 }
    }
);

module.exports =
    mongoose.models.Allergen || mongoose.model('Allergen', allergenSchema);
