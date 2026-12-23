const Joi = require('joi');

const { opaqueId } = require('./identifiers');

const Supplier = require('../../domain/supplier/Supplier');

const supplierIdParams = Joi.object({
    id: Joi.string()
        .trim()
        .max(Supplier.ID_MAX_LENGTH)
        .pattern(Supplier.ID_PATTERN)
        .required()
});

const searchSuppliersQuery = Joi.object({
    text: Joi.string().trim().min(1).max(100)
});

const createSupplierBody = Joi.object({
    id: Joi.string().trim().max(Supplier.ID_MAX_LENGTH).pattern(Supplier.ID_PATTERN).required(),
    name: Joi.string().trim().max(Supplier.NAME_MAX_LENGTH).allow('', null)
});

const updateSupplierBody = Joi.object({
    name: Joi.string().trim().max(Supplier.NAME_MAX_LENGTH).allow('', null).required()
});

const supplierScenarioIdParams = Joi.object({
    id: opaqueId.required()
});

const searchSupplierScenariosQuery = Joi.object({
    name: Joi.string().trim().min(1).max(100)
});

// The document itself is validated by the domain, which reports every problem
// with its JSON path; here only the envelope is checked.
const scenarioDocument = Joi.object().unknown(true).required();

const previewSupplierScenarioBody = Joi.object({
    scenario: scenarioDocument
});

const confirmSupplierScenarioBody = Joi.object({
    confirmed: Joi.boolean().strict().required(),
    scenario: scenarioDocument
});

const reviseSupplierScenarioBody = confirmSupplierScenarioBody.keys({
    expectedVersion: Joi.number().integer().min(1)
});

module.exports = {
    supplierIdParams,
    searchSuppliersQuery,
    createSupplierBody,
    updateSupplierBody,
    supplierScenarioIdParams,
    searchSupplierScenariosQuery,
    previewSupplierScenarioBody,
    confirmSupplierScenarioBody,
    reviseSupplierScenarioBody
};
