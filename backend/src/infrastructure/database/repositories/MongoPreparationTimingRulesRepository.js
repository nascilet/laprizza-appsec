const PreparationTimingRulesRepository = require(
    '../../../application/interfaces/PreparationTimingRulesRepository'
);
const PreparationTimingRules = require('../../../domain/preparationTiming/PreparationTimingRules');
const PreparationTimingRulesModel = require('../models/PreparationTimingRulesModel');
const { withDuplicateKeyAsConflict } = require('../duplicateKey');

function toDomain(document) {
    if (!document) {
        return null;
    }

    const { _id, ...state } = document;

    return new PreparationTimingRules({ version: _id, ...state });
}

function toDocument(rules) {
    const { version, unit, ...state } = rules.toJSON();

    return { _id: version, ...state };
}

class MongoPreparationTimingRulesRepository extends PreparationTimingRulesRepository {
    async create(rules, transaction = null) {
        await PreparationTimingRulesModel.init();

        await withDuplicateKeyAsConflict(
            () => PreparationTimingRulesModel.create([toDocument(rules)], { session: transaction }),
            `As regras de tempo ${rules.version} já existem.`
        );

        return rules;
    }

    async save(rules, transaction = null) {
        const { status, activatedAt, retiredAt } = rules.toJSON();

        await PreparationTimingRulesModel.init();

        await withDuplicateKeyAsConflict(
            () => PreparationTimingRulesModel.updateOne(
                { _id: rules.version },
                { $set: { status, activatedAt, retiredAt } },
                { session: transaction }
            ),
            'Já existe outra versão ativa das regras de tempo.'
        );

        return rules;
    }

    async findByVersion(version, transaction = null) {
        if (typeof version !== 'string') {
            return null;
        }

        return toDomain(await PreparationTimingRulesModel.findById(version).session(transaction).lean());
    }

    async findActive(transaction = null) {
        return toDomain(await PreparationTimingRulesModel.findOne({ status: 'ACTIVE' }).session(transaction).lean());
    }

    async findAll() {
        const documents = await PreparationTimingRulesModel.find().sort({ createdAt: -1, _id: -1 }).lean();

        return documents.map(toDomain);
    }
}

module.exports = MongoPreparationTimingRulesRepository;
