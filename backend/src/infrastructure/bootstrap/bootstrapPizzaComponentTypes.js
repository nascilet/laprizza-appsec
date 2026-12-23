
'use strict';

const PizzaComponentType = require('../../domain/pizzaComponentType/PizzaComponentType');
const PizzaComponentTypeModel = require(
    '../database/models/PizzaComponentTypeModel'
);

const BootstrapRunner = require(
    './BootstrapRunner'
);

const BOOTSTRAP_ID = 'pizza-component-types-v1';

const initialTypes = [
    {
        name: 'Base Dough',
        minComponents: 1,
        maxComponents: 1,
        assemblyOrder: 1
    },
    {
        name: 'Base Sauce',
        minComponents: 0,
        maxComponents: 1,
        assemblyOrder: 2
    },
    {
        name: 'Cheese',
        minComponents: 0,
        maxComponents: 1,
        assemblyOrder: 3
    },
    {
        name: 'Topping',
        minComponents: 0,
        maxComponents: null,
        assemblyOrder: 4
    }
];

async function bootstrapPizzaComponentTypes() {
    await PizzaComponentTypeModel.init();

    await BootstrapRunner.run(
        BOOTSTRAP_ID,
        async session => {
            for (const type of initialTypes) {
                // Preserve existing Manager-managed types.
                const existingByName =
                    await PizzaComponentTypeModel
                        .findOne({
                            name: type.name
                        })
                        .session(session)
                        .lean();

                if (existingByName) {
                    continue;
                }

                // The original type may have been renamed.
                // Do not replace the occupant of its
                // initial assembly order.
                const existingByOrder =
                    await PizzaComponentTypeModel
                        .findOne({
                            assemblyOrder:
                                type.assemblyOrder
                        })
                        .session(session)
                        .lean();

                if (existingByOrder) {
                    continue;
                }

                await PizzaComponentTypeModel.create(
                    [{ _id: PizzaComponentType.create(type).code, ...type }],
                    { session }
                );
            }
        }
    );
}

module.exports = bootstrapPizzaComponentTypes;
