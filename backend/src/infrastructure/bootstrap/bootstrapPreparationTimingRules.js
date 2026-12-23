'use strict';

const PreparationTimingRules = require('../../domain/preparationTiming/PreparationTimingRules');
const PreparationTimingRulesModel = require('../database/models/PreparationTimingRulesModel');
const CounterModel = require('../database/models/CounterModel');

const BootstrapRunner = require('./BootstrapRunner');

const BOOTSTRAP_ID = 'preparation-timing-rules-v1';
const FIRST_VERSION = 'TR-001';

// BCK13: the AI07 timing rules of the specification, active from the start.
async function bootstrapPreparationTimingRules() {
    await PreparationTimingRulesModel.init();

    await BootstrapRunner.run(
        BOOTSTRAP_ID,
        async session => {
            if (await PreparationTimingRulesModel.exists({}).session(session)) {
                return;
            }

            const now = new Date();
            const rules = PreparationTimingRules.draft({
                version: FIRST_VERSION,
                ...PreparationTimingRules.SPECIFICATION_DEFAULTS,
                createdBy: null,
                now
            });
            rules.activate(now);

            const { version, unit, ...state } = rules.toJSON();
            await PreparationTimingRulesModel.create([{ _id: version, ...state }], { session });

            // Later versions continue from TR-002.
            await CounterModel.updateOne(
                { _id: 'sequence:preparationTimingRules' },
                { $max: { value: 1 } },
                { upsert: true, session }
            );
        }
    );
}

module.exports = bootstrapPreparationTimingRules;
