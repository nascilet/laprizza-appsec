// Implementations throw when a required value is missing or invalid.
class ApplicationSettings {
    // Without a trailing slash, so that paths can be appended.
    get frontendUrl() {
        throw new Error('Not implemented.');
    }

    get invitationExpiryHours() {
        throw new Error('Not implemented.');
    }

    get passwordResetExpiryMinutes() {
        throw new Error('Not implemented.');
    }

    get planningDemoEnabled() {
        throw new Error('Not implemented.');
    }
}

module.exports = ApplicationSettings;
