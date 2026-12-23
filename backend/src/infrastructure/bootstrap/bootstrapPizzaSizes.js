
'use strict';

const PizzaSize = require('../../domain/pizzaSize/PizzaSize');
const PizzaSizeModel = require(
    '../database/models/PizzaSizeModel'
);

const BootstrapRunner = require(
    './BootstrapRunner'
);

const BOOTSTRAP_ID = 'pizza-sizes-v1';

const COLLATION = {
    locale: 'en',
    strength: 2
};

const initialSizes = [
    'Small',
    'Medium',
    'Large'
];

async function bootstrapPizzaSizes() {
    await PizzaSizeModel.init();

    await BootstrapRunner.run(
        BOOTSTRAP_ID,
        async session => {
            for (const name of initialSizes) {
                const existing = await PizzaSizeModel
                    .findOne({ name })
                    .collation(COLLATION)
                    .session(session)
                    .lean();

                if (existing) {
                    continue;
                }

                await PizzaSizeModel.create(
                    [{ _id: PizzaSize.create({ name }).code, name }],
                    { session }
                );
            }
        }
    );
}

module.exports = bootstrapPizzaSizes;
