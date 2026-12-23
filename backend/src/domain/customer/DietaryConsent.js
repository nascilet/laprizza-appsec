const Consent = require('./Consent');

// Explicit consent to record dietary restrictions, which may reveal health
// data (GDPR art. 9(2)(a), GDP01). Only the Customer gives or withdraws it.
class DietaryConsent extends Consent {
    static get label() {
        return 'consentimento para as restrições alimentares';
    }
}

module.exports = DietaryConsent;
