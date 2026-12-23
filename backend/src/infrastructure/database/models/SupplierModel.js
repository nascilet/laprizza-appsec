const mongoose = require('mongoose');

// The identifier is the supplier's business code (e.g. "SUP-001"), used as-is
// in supplier JSON files (WEB07).
const supplierSchema = new mongoose.Schema(
    {
        _id: {
            type: String,
            required: true,
            trim: true,
            maxlength: 50
        },
        name: {
            type: String,
            trim: true,
            maxlength: 100,
            default: null
        }
    },
    {
        timestamps: true
    }
);

module.exports =
    mongoose.models.Supplier || mongoose.model('Supplier', supplierSchema);
