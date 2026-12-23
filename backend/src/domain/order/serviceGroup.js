'use strict';

const DomainValidationError = require('../errors/DomainValidationError');
const { isOrderNumber } = require('../shared/identity');

// Each order is its own group (its order number), so a reused marker never
// merges orders. Simulated pizzas use synthetic "SIM-<id>" groups.

const SYNTHETIC_PREFIX = 'SIM-';
const SYNTHETIC_PATTERN = /^SIM-[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

function ofOrder(orderNumber) {
    if (!isOrderNumber(orderNumber)) {
        throw new DomainValidationError('O grupo de uma encomenda é o seu número (ex.: ORD-000123).');
    }

    return orderNumber;
}

function synthetic(id) {
    const groupId = `${SYNTHETIC_PREFIX}${id}`;

    if (!SYNTHETIC_PATTERN.test(groupId)) {
        throw new DomainValidationError('O identificador de um grupo simulado é inválido.');
    }

    return groupId;
}

function isSynthetic(groupId) {
    return typeof groupId === 'string' && SYNTHETIC_PATTERN.test(groupId);
}

function isValid(groupId) {
    return isOrderNumber(groupId) || isSynthetic(groupId);
}

module.exports = {
    SYNTHETIC_PREFIX,
    ofOrder,
    synthetic,
    isSynthetic,
    isValid
};
