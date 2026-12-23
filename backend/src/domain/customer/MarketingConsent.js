const Consent = require('./Consent');

// Marketing consent is optional and is never granted by default: registration,
// activation, and authentication leave it withdrawn (AA07, GDPR).
class MarketingConsent extends Consent {
    static get label() {
        return 'consentimento de marketing';
    }
}

module.exports = MarketingConsent;
