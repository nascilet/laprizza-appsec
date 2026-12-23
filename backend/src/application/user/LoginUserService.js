const AuthenticationError = require('../errors/AuthenticationError');
const ForbiddenError = require('../errors/ForbiddenError');
const TooManyRequestsError = require('../errors/TooManyRequestsError');

const {
    FAILURE_WINDOW_MS,
    isLocked,
    shouldLock,
    lockUntil,
    secondsUntilUnlock
} = require('../../domain/user/LoginThrottlePolicy');

// AA01: a mesma mensagem para email inexistente e password errada.
const INVALID_CREDENTIALS_MESSAGE = 'Email ou password inválidos.';

const LOCKED_MESSAGE =
    'Demasiadas tentativas falhadas. Tenta novamente dentro de alguns minutos.';

class LoginUserService {
    constructor({ userRepository, loginAttemptRepository, passwordHasher }) {
        if (!userRepository || !loginAttemptRepository || !passwordHasher) {
            throw new Error(
                'LoginUserService requer um UserRepository, ' +
                'um LoginAttemptRepository e um PasswordHasher.'
            );
        }

        this.userRepository = userRepository;
        this.loginAttemptRepository = loginAttemptRepository;
        this.passwordHasher = passwordHasher;
    }

    async execute({ email, password }) {
        if (
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            !email.trim() ||
            !password
        ) {
            throw new AuthenticationError(INVALID_CREDENTIALS_MESSAGE);
        }

        const normalizedEmail = email.trim().toLowerCase();
        const now = new Date();

        // AA01: um email bloqueado não chega a verificar a password.
        const attempt =
            await this.loginAttemptRepository.findByIdentifier(
                normalizedEmail,
                now
            );

        if (isLocked(attempt, now)) {
            throw new TooManyRequestsError(
                LOCKED_MESSAGE,
                secondsUntilUnlock(attempt, now)
            );
        }

        const user =
            await this.userRepository.findByEmailWithPassword(
                normalizedEmail
            );

        // AA01: a comparação é sempre feita, mesmo sem conta,
        // para não revelar pelo tempo de resposta se a conta existe.
        const passwordMatches = await this.passwordHasher.verify(
            password,
            user?.passwordHash ?? null
        );

        if (!user || !user.passwordHash || !passwordMatches) {
            await this.registerFailure(normalizedEmail, now);

            throw new AuthenticationError(INVALID_CREDENTIALS_MESSAGE);
        }

        await this.loginAttemptRepository.reset(normalizedEmail);

        // AA03: só depois de validar a password se indica o motivo,
        // para não revelar se a conta existe.
        if (
            !user.active ||
            !Array.isArray(user.roles) ||
            user.roles.length === 0
        ) {
            throw new ForbiddenError(
                'Acesso negado: a conta está inativa ou não tem roles ativas.'
            );
        }

        return {
            id: user.id,
            roles: user.roles
        };
    }

    async registerFailure(identifier, now) {
        const attempt =
            await this.loginAttemptRepository.registerFailure(
                identifier,
                now,
                FAILURE_WINDOW_MS
            );

        if (shouldLock(attempt?.failedCount)) {
            await this.loginAttemptRepository.lock(
                identifier,
                lockUntil(now)
            );
        }
    }
}

module.exports = LoginUserService;
