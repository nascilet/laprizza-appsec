const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema(
    {
        street: { type: String, required: true, trim: true, maxlength: 200 },
        city: { type: String, required: true, trim: true, maxlength: 100 },
        postalCode: { type: String, required: true, trim: true, maxlength: 20 }
    },
    { _id: false }
);

const consentSchema = new mongoose.Schema(
    {
        granted: { type: Boolean, required: true, default: false },
        updatedAt: { type: Date, default: null }
    },
    { _id: false }
);

// _id is the customer number (ADR-0024), e.g. "CUS-000001".
const customerSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        userId: {
            type: String,
            ref: 'User',
            required: [true, 'O Customer tem de ter um User associado.'],
            unique: true
        },

        phoneNumber: {
            type: String,
            required: [true, 'O número de telefone do cliente é obrigatório.'],
            trim: true,
            match: [
                /^\+?[0-9\s().-]{7,20}$/,
                'O número de telefone do cliente é inválido.'
            ]
        },

        dietaryRestrictions: {
            type: [{
                type: String,
                trim: true
            }],
            default: [],
            validate: {
                validator: function (restrictions) {
                    return Array.isArray(restrictions) &&
                        restrictions.every(
                            restriction =>
                                typeof restriction === 'string' &&
                                restriction.trim().length > 0
                        );
                },
                message: 'As restrições alimentares têm de ser válidas.'
            }
        },

        addresses: {
            type: [addressSchema],
            default: []
        },

        // Never granted by default (AA07, GDPR).
        marketingConsent: {
            type: consentSchema,
            default: () => ({ granted: false, updatedAt: null })
        },

        // Explicit consent for the dietary restrictions (GDP01).
        dietaryConsent: {
            type: consentSchema,
            default: () => ({ granted: false, updatedAt: null })
        }
    },
    {
        timestamps: true
    }
);

customerSchema.index({ phoneNumber: 1 });

const CustomerModel = mongoose.model('Customer', customerSchema);

module.exports = CustomerModel;
