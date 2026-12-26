const { trimCharacter } = require('../../domain/shared/text');
const ApplicationSettings = require('../../application/interfaces/ApplicationSettings');

const DEFAULT_INVITATION_EXPIRY_HOURS = 48;
const DEFAULT_PASSWORD_RESET_EXPIRY_MINUTES = 30;

function positiveNumber(name, fallback) {
    const value = Number(process.env[name] || fallback);

    if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`${name} tem de ser um número positivo.`);
    }

    return value;
}

// Read on each access, so tests and restarts see the current environment.
class EnvironmentApplicationSettings extends ApplicationSettings {
    get frontendUrl() {
        const value = process.env.FRONTEND_URL;

        if (typeof value !== 'string' || !value.trim()) {
            throw new Error('A variável FRONTEND_URL não está configurada.');
        }

        return trimCharacter(value.trim(), '/', { start: false });
    }

    get invitationExpiryHours() {
        return positiveNumber('INVITATION_EXPIRY_HOURS', DEFAULT_INVITATION_EXPIRY_HOURS);
    }

    get passwordResetExpiryMinutes() {
        return positiveNumber('PASSWORD_RESET_EXPIRY_MINUTES', DEFAULT_PASSWORD_RESET_EXPIRY_MINUTES);
    }

    get planningDemoEnabled() {
        return process.env.PLANNING_DEMO_ENABLED === 'true';
    }
}

module.exports = EnvironmentApplicationSettings;
