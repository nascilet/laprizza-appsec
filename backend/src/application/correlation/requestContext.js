'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');

// AA09 (ADR-0037): the correlation identifier of the request being served.
// The presentation layer opens the context; adapters that call other services
// (HttpPlanningService) read it without it being passed through every call.
const storage = new AsyncLocalStorage();

function runWithContext(context, callback) {
    return storage.run(Object.freeze({ ...context }), callback);
}

function currentCorrelationId() {
    return storage.getStore()?.correlationId ?? null;
}

module.exports = { runWithContext, currentCorrelationId };
