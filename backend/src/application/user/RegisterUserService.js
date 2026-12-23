const User = require('../../domain/user/User');
const { isValidRole } = require('../../domain/user/Role');
const { assertValidPassword } = require('../../domain/user/PasswordPolicy');
const ConflictError = require('../errors/ConflictError');

class RegisterUserService {
    constructor({
        userRepository,
        passwordHasher,
        idGenerator,
        createInvitationService = null
    }) {
        if (!userRepository || !passwordHasher || !idGenerator) {
            throw new Error(
                'RegisterUserService requer um UserRepository, ' +
                'um PasswordHasher e um IdGenerator.'
            );
        }

        this.userRepository = userRepository;
        this.passwordHasher = passwordHasher;
        this.idGenerator = idGenerator;
        this.createInvitationService = createInvitationService;
    }

    async execute({
                      name,
                      email,
                      password,
                      role,
                      active,
                      sendActivationInvitation = false
                  }) {

        assertValidPassword(password, { email });

        if (!isValidRole(role)) {
            throw new Error('A role indicada é inválida.');
        }

        if (typeof active !== 'boolean') {
            throw new Error(
                'O estado inicial da conta tem de ser indicado.'
            );
        }

        if (typeof sendActivationInvitation !== 'boolean') {
            throw new Error(
                'A opção de envio do convite é inválida.'
            );
        }

        if (sendActivationInvitation && active) {
            throw new Error(
                'Não é possível enviar um convite para uma conta ativa.'
            );
        }

        if (
            sendActivationInvitation &&
            !this.createInvitationService
        ) {
            throw new Error(
                'CreateInvitationService não foi configurado.'
            );
        }

        const normalizedEmail =
            typeof email === 'string'
                ? email.trim().toLowerCase()
                : email;

        if (!normalizedEmail) {
            throw new Error('O email é obrigatório.');
        }

        const existingUser =
            await this.userRepository.findByEmail(normalizedEmail);

        // AA03: um email existente nunca cria nem altera uma conta (409).
        if (existingUser) {
            throw new ConflictError(
                'Já existe um utilizador com este email.'
            );
        }

        const passwordHash = await this.passwordHasher.hash(password);

        const id = this.idGenerator.nextId();

        const user = new User({
            id,
            name,
            email: normalizedEmail,
            passwordHash,
            roles: [role],
            active,
            activatedAt: active ? new Date() : null
        });

        const savedUser = await this.userRepository.create({
            id: user.id,
            name: user.name,
            email: user.email,
            passwordHash: user.passwordHash,
            roles: user.roles,
            active: user.active,
            activatedAt: user.activatedAt
        });

        let invitationResult = null;

        if (sendActivationInvitation) {
            invitationResult =
                await this.createInvitationService.createForUser(
                    savedUser,
                    null
                );
        }

        // Never expose passwordHash.
        return {
            id: savedUser.id,
            name: savedUser.name,
            email: savedUser.email,
            roles: savedUser.roles,
            active: savedUser.active,
            activatedAt: savedUser.activatedAt,
            createdAt: savedUser.createdAt,
            invitation: invitationResult
                ? {
                    emailSent: invitationResult.emailSent,
                    message: invitationResult.message,
                    expiresAt: invitationResult.expiresAt
                }
                : null
        };
    }
}

module.exports = RegisterUserService;
