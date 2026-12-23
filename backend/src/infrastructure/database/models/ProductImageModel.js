const mongoose = require('mongoose');

// Picture of a product shown in the catalogue. Kept apart from the product
// document so product queries do not carry the binary data.
const productImageSchema = new mongoose.Schema(
    {
        productId: {
            type: String,
            required: true,
            unique: true
        },

        contentType: {
            type: String,
            required: true
        },

        data: {
            type: Buffer,
            required: true
        },

        // Small version for lists and thumbnails (WEB08), made from `data`.
        thumbnail: {
            contentType: { type: String },
            data: { type: Buffer }
        }
    },
    {
        timestamps: true
    }
);

const ProductImageModel = mongoose.model('ProductImage', productImageSchema);

module.exports = ProductImageModel;
