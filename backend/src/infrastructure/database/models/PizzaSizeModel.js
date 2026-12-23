const mongoose = require('mongoose');

// _id is the pizza size code (ADR-0024), e.g. "MEDIUM".
const pizzaSizeSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        name: {
            type: String,
            required: [true, 'O nome do tamanho de pizza é obrigatório.'],
            trim: true,
            maxlength: [
                50,
                'O nome do tamanho de pizza não pode ter mais de 50 caracteres.'
            ]
        }
    },
    {
        timestamps: true
    }
);


pizzaSizeSchema.index(
    { name: 1 },
    {
        unique: true,
        collation: { locale: 'en', strength: 2 }
    }
);

module.exports =
    mongoose.models.PizzaSize || mongoose.model('PizzaSize', pizzaSizeSchema);