
class FakeCustomerRepository {
    constructor(customers = []) {
        this.customers = customers.map(customer => ({
            ...customer,
            dietaryRestrictions: [
                ...(customer.dietaryRestrictions ?? [])
            ]
        }));
    }

    async create(customerData) {
        const now = new Date('2026-01-01T00:00:00.000Z');

        const customer = {
            ...customerData,
            dietaryRestrictions: [
                ...(customerData.dietaryRestrictions ?? [])
            ],
            createdAt: now,
            updatedAt: now
        };

        this.customers.push(customer);

        return { ...customer };
    }

    async findById(id) {
        const customer = this.customers.find(
            item => item.customerNumber === id
        );

        return customer ? this.toCustomerData(customer) : null;
    }

    async findAll(filters = {}) {
        let results = [...this.customers];

        if (filters.name !== undefined) {
            const name = filters.name.toLowerCase();

            results = results.filter(customer =>
                customer.name.toLowerCase().includes(name)
            );
        }

        if (filters.email !== undefined) {
            const email = filters.email.toLowerCase();

            results = results.filter(customer =>
                (customer.email ?? '').toLowerCase() === email
            );
        }

        if (filters.phoneNumber !== undefined) {
            const phoneNumber = filters.phoneNumber.toLowerCase();

            results = results.filter(customer =>
                (customer.phoneNumber ?? '')
                    .toLowerCase()
                    .includes(phoneNumber)
            );
        }

        return results
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(customer => this.toCustomerData(customer));
    }

    async findByUserId(userId) {
        const customer = this.customers.find(
            item => item.userId === userId
        );

        return customer ? this.toCustomerData(customer) : null;
    }

    async updateById(id, updates) {
        const index = this.customers.findIndex(
            customer => customer.customerNumber === id
        );

        if (index === -1) {
            return null;
        }

        this.customers[index] = {
            ...this.customers[index],
            ...updates,
            dietaryRestrictions: updates.dietaryRestrictions
                ? [...updates.dietaryRestrictions]
                : [...(this.customers[index].dietaryRestrictions ?? [])],
            updatedAt: new Date('2026-01-02T00:00:00.000Z')
        };

        return this.toCustomerData(this.customers[index]);
    }

    toCustomerData(customer) {
        return {
            customerNumber: customer.customerNumber,
            userId: customer.userId ?? null,
            name: customer.name,
            email: customer.email ?? null,
            phoneNumber: customer.phoneNumber ?? null,
            dietaryRestrictions: [
                ...(customer.dietaryRestrictions ?? [])
            ],
            addresses: (customer.addresses ?? []).map(address => ({ ...address })),
            marketingConsent: customer.marketingConsent
                ? { ...customer.marketingConsent }
                : { granted: false, updatedAt: null },
            dietaryConsent: customer.dietaryConsent
                ? { ...customer.dietaryConsent }
                : { granted: false, updatedAt: null },
            createdAt: customer.createdAt,
            updatedAt: customer.updatedAt
        };
    }
}

module.exports = FakeCustomerRepository;
