const { isCustomerNumber, isOpaqueId } = require('../shared/identity');
const DomainValidationError = require('../errors/DomainValidationError');
const { parsePhoneNumberFromString } = require('libphonenumber-js');

const Address = require('./Address');
const MarketingConsent = require('./MarketingConsent');
const DietaryConsent = require('./DietaryConsent');

const MAX_ADDRESSES = 10;

function toAddresses(addresses) {
    if (!Array.isArray(addresses)) {
        throw new DomainValidationError('As moradas têm de ser fornecidas numa lista.');
    }

    if (addresses.length > MAX_ADDRESSES) {
        throw new DomainValidationError(
            `O cliente não pode ter mais de ${MAX_ADDRESSES} moradas.`
        );
    }

    const unique = [];

    for (const address of addresses.map(address => Address.from(address))) {
        if (!unique.some(existing => existing.equals(address))) {
            unique.push(address);
        }
    }

    return unique;
}

class Customer {
    constructor({
        customerNumber,
        userId,
        phoneNumber,
        dietaryRestrictions = [],
        addresses = [],
        marketingConsent = MarketingConsent.notGranted(),
        dietaryConsent = DietaryConsent.notGranted()
    }) {
        // Identity (ADR-0024): the customer number, e.g. CUS-000001.
        if (!isCustomerNumber(customerNumber)) {
            throw new DomainValidationError('O número de cliente é inválido (ex.: CUS-000001).');
        }

        if (!isOpaqueId(userId)) {
            throw new DomainValidationError(
                'O Customer persistente tem de estar associado a um User.'
            );
        }

        if (typeof phoneNumber !== 'string' || !phoneNumber.trim()) {
            throw new DomainValidationError(
                'O número de telefone do cliente é obrigatório.'
            );
        }

        const normalizedPhoneNumber = phoneNumber.trim();
        const parsedPhoneNumber = parsePhoneNumberFromString(
            normalizedPhoneNumber,
            'PT'
        );

        if (!parsedPhoneNumber || !parsedPhoneNumber.isValid()) {
            throw new DomainValidationError(
                'O número de telefone do cliente é inválido.'
            );
        }

        if (
            !Array.isArray(dietaryRestrictions) ||
            !dietaryRestrictions.every(
                item => typeof item === 'string' && item.trim()
            )
        ) {
            throw new DomainValidationError(
                'As restrições alimentares têm de ser descrições válidas.'
            );
        }

        this.customerNumber = customerNumber;
        this.userId = userId;
        this.phoneNumber = normalizedPhoneNumber;
        this.dietaryRestrictions = [
            ...new Set(dietaryRestrictions.map(item => item.trim()))
        ];
        this.addresses = toAddresses(addresses);
        this.marketingConsent = MarketingConsent.from(marketingConsent);
        this.dietaryConsent = DietaryConsent.from(dietaryConsent);
    }

    // Marketing consent is deliberately not updatable here: it is an optional
    // choice that only the Customer makes (changeMarketingConsent).
    // New dietary restrictions are only recorded with the Customer's explicit
    // consent, whoever records them (GDP01). Removing them never needs it.
    update({ phoneNumber, dietaryRestrictions, addresses }) {
        const updated = new Customer({
            customerNumber: this.customerNumber,
            userId: this.userId,
            phoneNumber: phoneNumber === undefined
                ? this.phoneNumber
                : phoneNumber,
            dietaryRestrictions: dietaryRestrictions === undefined
                ? this.dietaryRestrictions
                : dietaryRestrictions,
            addresses: addresses === undefined
                ? this.addresses
                : addresses,
            marketingConsent: this.marketingConsent,
            dietaryConsent: this.dietaryConsent
        });

        const addsRestrictions = updated.dietaryRestrictions.some(
            restriction => !this.dietaryRestrictions.includes(restriction)
        );

        if (addsRestrictions && !this.dietaryConsent.granted) {
            throw new DomainValidationError(
                'As restrições alimentares só podem ser registadas com o consentimento explícito do cliente.'
            );
        }

        this.phoneNumber = updated.phoneNumber;
        this.dietaryRestrictions = updated.dietaryRestrictions;
        this.addresses = updated.addresses;
    }

    changeMarketingConsent(granted, date = new Date()) {
        this.marketingConsent = this.marketingConsent.change(granted, date);
    }

    // Without consent there is no ground to keep the restrictions, so
    // withdrawing it removes them.
    changeDietaryConsent(granted, date = new Date()) {
        this.dietaryConsent = this.dietaryConsent.change(granted, date);

        if (!this.dietaryConsent.granted) {
            this.dietaryRestrictions = [];
        }
    }

    // Plain data handed to the repository port.
    toData() {
        return {
            customerNumber: this.customerNumber,
            userId: this.userId,
            phoneNumber: this.phoneNumber,
            dietaryRestrictions: [...this.dietaryRestrictions],
            addresses: this.addresses.map(address => address.toJSON()),
            marketingConsent: this.marketingConsent.toJSON(),
            dietaryConsent: this.dietaryConsent.toJSON()
        };
    }
}

Customer.MAX_ADDRESSES = MAX_ADDRESSES;

module.exports = Customer;
