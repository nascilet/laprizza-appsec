const ConflictError = require('../../application/errors/ConflictError');

// Optimistic concurrency on an explicit `version` field.
async function saveVersioned(Model, entity, changes, transaction) {
    const result = await Model.updateOne(
        { _id: entity.id, version: entity.version },
        { $set: changes, $inc: { version: 1 } },
        { session: transaction }
    );

    if (result.matchedCount === 0) {
        throw new ConflictError('O registo foi alterado entretanto. Volte a carregá-lo.', 'STALE_VERSION');
    }
}

module.exports = saveVersioned;
