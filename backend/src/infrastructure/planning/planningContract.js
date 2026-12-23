'use strict';

const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');

// Copy of docs/contracts/preparation-planning-v1.schema.json, the single
// source of the contract (ADR-0025); the copy is part of the image, and a
// test fails if the two diverge.
const schema = require('./contracts/preparation-planning-v1.schema.json');

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(schema);

const validateResult = ajv.getSchema(`${schema.$id}#/$defs/scheduleResult`);
const validateSnapshot = ajv.getSchema(`${schema.$id}#/$defs/planningInputSnapshot`);

function problemsOf(validate, value) {
    if (validate(value)) {
        return [];
    }

    return validate.errors.slice(0, 20).map(error => ({
        code: 'CONTRACT_VIOLATION',
        path: error.instancePath || '/',
        message: error.message
    }));
}

const scheduleResultProblems = result => problemsOf(validateResult, result);
const planningInputSnapshotProblems = snapshot => problemsOf(validateSnapshot, snapshot);

module.exports = { scheduleResultProblems, planningInputSnapshotProblems };
