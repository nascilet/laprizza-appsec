const DomainValidationError = require('../errors/DomainValidationError');

// Not bound to a pizza size. Cardinality rules depend on the Pizza Component
// Types, so they are validated by the Application layer.
class PizzaConfiguration {
    constructor({ components, ...unknown } = {}) {
        const unknownFields = Object.keys(unknown);

        if (unknownFields.length > 0) {
            throw new DomainValidationError(
                `Pizza configuration field is not supported: ${unknownFields[0]}.`
            );
        }

        if (!Array.isArray(components)) {
            throw new DomainValidationError(
                'Pizza configuration components must be an array.'
            );
        }

        const componentIds = components.map(id => {
            if (typeof id !== 'string' || !id.trim()) {
                throw new DomainValidationError(
                    'Pizza component identifier is required.'
                );
            }

            return id.trim();
        });

        if (new Set(componentIds).size !== componentIds.length) {
            throw new DomainValidationError(
                'The same pizza component cannot occur more than once in a pizza configuration.'
            );
        }

        this.components = Object.freeze(componentIds);

        Object.freeze(this);
    }

    includes(productId) {
        return this.components.includes(productId);
    }

    toJSON() {
        return {
            components: [...this.components]
        };
    }
}

module.exports = PizzaConfiguration;
