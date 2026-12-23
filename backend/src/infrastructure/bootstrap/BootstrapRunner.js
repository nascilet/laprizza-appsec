
'use strict';

const mongoose = require('mongoose');

const BootstrapStateModel = require(
    '../database/models/BootstrapStateModel'
);

const MAX_ATTEMPTS = 5;

function isRetryable(error) {
    return (
        error?.hasErrorLabel?.('TransientTransactionError') ||
        error?.code === 112 ||
        error?.codeName === 'WriteConflict' ||
        error?.code === 11000
    );
}

function delay(milliseconds) {
    return new Promise(resolve => {
        setTimeout(resolve, milliseconds);
    });
}

class BootstrapRunner {
    static async run(id, initialize) {
        if (
            typeof id !== 'string' ||
            id.trim().length === 0
        ) {
            throw new Error(
                'A bootstrap identifier is required.'
            );
        }

        if (typeof initialize !== 'function') {
            throw new Error(
                'A bootstrap initializer is required.'
            );
        }

        // Ensure the marker collection exists before
        // opening a transaction.
        await BootstrapStateModel.createCollection();

        for (
            let attempt = 1;
            attempt <= MAX_ATTEMPTS;
            attempt++
        ) {
            try {
                let skipped = false;

                await mongoose.connection.transaction(
                    async session => {
                        const existing =
                            await BootstrapStateModel
                                .findById(id)
                                .session(session)
                                .lean();

                        if (existing) {
                            skipped = true;
                            return;
                        }

                        // The marker insertion coordinates
                        // concurrent application instances.
                        await BootstrapStateModel.create(
                            [{
                                _id: id,
                                completedAt: new Date()
                            }],
                            { session }
                        );

                        // Every database operation performed
                        // by the initializer must use session.
                        await initialize(session);
                    },
                    {
                        readPreference: 'primary',
                        readConcern: {
                            level: 'snapshot'
                        },
                        writeConcern: {
                            w: 'majority'
                        }
                    }
                );

                if (skipped) {
                    console.log(
                        `[Bootstrap] ${id} already initialized.`
                    );
                } else {
                    console.log(
                        `[Bootstrap] ${id} initialized successfully.`
                    );
                }

                return;
            } catch (error) {
                // A competing instance may have committed
                // the same bootstrap successfully.
                const completed =
                    await BootstrapStateModel.exists({
                        _id: id
                    });

                if (completed) {
                    console.log(
                        `[Bootstrap] ${id} already initialized.`
                    );
                    return;
                }

                if (
                    !isRetryable(error) ||
                    attempt === MAX_ATTEMPTS
                ) {
                    throw error;
                }

                await delay(attempt * 200);
            }
        }
    }
}

module.exports = BootstrapRunner;
