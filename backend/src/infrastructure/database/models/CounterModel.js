const mongoose = require('mongoose');

// Named sequences (e.g. customer numbers), incremented atomically.
const counterSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        value: { type: Number, required: true, default: 0 }
    },
    { versionKey: false }
);

module.exports = mongoose.models.Counter || mongoose.model('Counter', counterSchema);
