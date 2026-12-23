const DomainValidationError = require('../errors/DomainValidationError');

const VALUES = Object.freeze({
    UNIT: 'UNIT',
    GRAM: 'G',
    MILLILITRE: 'ML'
});

// Measure in which a Product's stock units are counted (e.g. 50 stock units
// of Mozzarella in grams). Stock quantities stay whole numbers and no
// conversion is ever made between measures, so it does not affect planning.
// Grams and millilitres avoid fractions (1 kg = 1000 g), so larger measures
// are not offered.
class MeasurementUnit {
    static get VALUES() {
        return VALUES;
    }

    static get DEFAULT() {
        return VALUES.UNIT;
    }

    static validate(value) {
        if (!Object.values(VALUES).includes(value)) {
            throw new DomainValidationError(
                `Measurement unit must be one of: ${Object.values(VALUES).join(', ')}.`
            );
        }

        return value;
    }
}

module.exports = MeasurementUnit;
