const CustomerRepository = require('../../../application/customer/CustomerRepository');
const CustomerModel = require('../models/CustomerModel');

const { withDuplicateKeyAsConflict } = require('../duplicateKey');

class MongoCustomerRepository extends CustomerRepository {
    toCustomerData(customer) {
        if (!customer) return null;

        const user = customer.userId && typeof customer.userId === 'object'
            ? customer.userId
            : null;

        return {
            customerNumber: customer._id.toString(),

            userId: user
                ? user._id.toString()
                : customer.userId?.toString() ?? null,

            ...(user && {
                user: {
                    name: user.name,
                    email: user.email
                }
            }),

            phoneNumber: customer.phoneNumber,
            dietaryRestrictions: [...customer.dietaryRestrictions],
            // Documents created before addresses and consent existed lack them.
            addresses: (customer.addresses ?? []).map(address => ({
                street: address.street,
                city: address.city,
                postalCode: address.postalCode
            })),
            marketingConsent: {
                granted: customer.marketingConsent?.granted === true,
                updatedAt: customer.marketingConsent?.updatedAt ?? null
            },
            dietaryConsent: {
                granted: customer.dietaryConsent?.granted === true,
                updatedAt: customer.dietaryConsent?.updatedAt ?? null
            },
            createdAt: customer.createdAt,
            updatedAt: customer.updatedAt
        };
    }

    async findById(id) {
        const customer = await CustomerModel.findById(id)
            .populate('userId', 'name email')
            .lean();

        return this.toCustomerData(customer);
    }

    async create(customerData, transaction = null) {
        const [customer] = await withDuplicateKeyAsConflict(
            () => CustomerModel.create(
                [{
                    _id: customerData.customerNumber,
                    userId: customerData.userId,
                    phoneNumber: customerData.phoneNumber,
                    dietaryRestrictions: customerData.dietaryRestrictions,
                    addresses: customerData.addresses ?? [],
                    marketingConsent: customerData.marketingConsent ?? {
                        granted: false,
                        updatedAt: null
                    },
                    dietaryConsent: customerData.dietaryConsent ?? {
                        granted: false,
                        updatedAt: null
                    }
                }],
                { session: transaction }
            ),
            'O utilizador já tem um perfil de cliente.'
        );

        // Inside a transaction the new document is only visible to the
        // transaction, so it is returned without the populated user.
        if (transaction) {
            return this.toCustomerData(customer.toObject());
        }

        return this.findById(customer._id);
    }

    async findAll(filters = {}) {
        const query = {};

        if (filters.phoneNumber !== undefined) {
            query.phoneNumber = {
                $regex: escapeRegex(filters.phoneNumber),
                $options: 'i'
            };
        }

        const customers = await CustomerModel.find(query)
            .populate('userId', 'name email')
            .lean();

        return customers
            .filter(customer => {
                const user = customer.userId;

                if (!user) return false;

                if (
                    filters.name !== undefined &&
                    !(user.name ?? '').toLowerCase()
                        .includes(filters.name.toLowerCase())
                ) {
                    return false;
                }

                if (
                    filters.email !== undefined &&
                    (user.email ?? '').toLowerCase() !==
                        filters.email.toLowerCase()
                ) {
                    return false;
                }

                return true;
            })
            .map(customer => this.toCustomerData(customer))
            .sort((a, b) =>
                a.userId.localeCompare(b.userId)
            );
    }

    async updateById(id, updates) {
        const customer = await CustomerModel.findByIdAndUpdate(
            id,
            updates,
            {
                new: true,
                runValidators: true
            }
        ).lean();

        return this.toCustomerData(customer);
    }

    async findByUserId(userId) {
        const customer = await CustomerModel.findOne({ userId })
            .populate('userId', 'name email')
            .lean();

        if (!customer || !customer.userId) {
            return null;
        }

        return {
            ...this.toCustomerData(customer),
            user: {
                name: customer.userId.name,
                email: customer.userId.email
            }
        };
    }
}

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = MongoCustomerRepository;