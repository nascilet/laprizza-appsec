const mongoose = require('mongoose');

// BCK13: immutable copy of every revision of a kitchen configuration, so
// saved plans and playback can load the layout and resources they used.
// Kept when the configuration is deleted.
const kitchenConfigurationRevisionSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        code: { type: String, required: true },
        revision: { type: Number, required: true },
        name: { type: String, required: true },
        content: { type: mongoose.Schema.Types.Mixed, required: true },
        createdAt: { type: Date, required: true }
    },
    {
        versionKey: false,
        minimize: false
    }
);

kitchenConfigurationRevisionSchema.index({ code: 1, revision: -1 }, { unique: true });

module.exports =
    mongoose.models.KitchenConfigurationRevision ||
    mongoose.model('KitchenConfigurationRevision', kitchenConfigurationRevisionSchema);
