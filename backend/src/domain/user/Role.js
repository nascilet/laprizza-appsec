const ROLES = Object.freeze({
    ADMINISTRATOR: 'Administrator',
    MANAGER: 'Manager',
    STAFF: 'Staff',
    CUSTOMER: 'Customer'
});

function isValidRole(role) {
    return Object.values(ROLES).includes(role);
}

module.exports = {
    ROLES,
    isValidRole
};