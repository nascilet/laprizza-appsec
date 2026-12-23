'use strict';

const LoginWithExternalIdentityService = require(
    '../../application/externalIdentity/LoginWithExternalIdentityService'
);
const LinkExternalIdentityService = require(
    '../../application/externalIdentity/LinkExternalIdentityService'
);
const ActivateExternalAccountService = require(
    '../../application/invitation/ActivateExternalAccountService'
);
const ConflictError = require('../../application/errors/ConflictError');
const ValidationError = require('../../application/errors/ValidationError');

const LOGIN = LoginWithExternalIdentityService.OUTCOMES;
const LINK = LinkExternalIdentityService.OUTCOMES;

const FLOW_MODES = Object.freeze({
    LOGIN: 'login',
    LINK: 'link',
    ACTIVATE: 'activate'
});

// Result of a link attempt -> [query parameter, code] shown by the SPA.
const LINK_RESULTS = Object.freeze({
    [LINK.LINKED]: ['success', 'google_linked'],
    [LINK.ALREADY_LINKED]: ['success', 'google_already_linked'],
    [LINK.ANOTHER_IDENTITY_LINKED]: ['error', 'google_already_linked'],
    [LINK.LINKED_TO_ANOTHER_ACCOUNT]: ['error', 'google_already_linked_elsewhere'],
    [LINK.EMAIL_MISMATCH]: ['error', 'google_email_mismatch']
});

// Login outcomes that do not create a session -> login error code.
const LOGIN_ERRORS = Object.freeze({
    [LOGIN.ACCOUNT_DISABLED]: 'account_disabled',
    [LOGIN.ACCESS_DENIED]: 'access_denied',
    [LOGIN.ACCOUNT_LINK_REQUIRED]: 'account_link_required'
});

function frontendOrigin() {
    return process.env.FRONTEND_URL || 'http://localhost:4200';
}

function frontendUrl(path) {
    return new URL(path, frontendOrigin()).toString();
}

function redirectTo(res, path) {
    return res.redirect(303, frontendUrl(path));
}

function redirectLoginError(res, code) {
    return redirectTo(res, `/login?error=${encodeURIComponent(code)}`);
}

function redirectLinkResult(res, type, code) {
    return redirectTo(res, `/account/security?${new URLSearchParams({ [type]: code })}`);
}

// The registration and activation cookies are HttpOnly, but these public
// POST endpoints still require the SPA origin.
function hasValidOrigin(req) {
    return req.get('Origin') === new URL(frontendOrigin()).origin;
}

class GoogleAuthController {
    constructor({
        beginExternalAuthenticationService,
        completeExternalAuthenticationService,
        loginWithExternalIdentityService,
        registerExternalCustomerService,
        getExternalIdentityLinkStatusService,
        startExternalIdentityLinkService,
        linkExternalIdentityService,
        activateExternalAccountService,
        getAuthenticatedUserService,
        sessionManager,
        externalAuthenticationCookies,
        securityEventRecorder = null
    }) {
        this.beginExternalAuthenticationService = beginExternalAuthenticationService;
        this.completeExternalAuthenticationService = completeExternalAuthenticationService;
        this.loginWithExternalIdentityService = loginWithExternalIdentityService;
        this.registerExternalCustomerService = registerExternalCustomerService;
        this.getExternalIdentityLinkStatusService = getExternalIdentityLinkStatusService;
        this.startExternalIdentityLinkService = startExternalIdentityLinkService;
        this.linkExternalIdentityService = linkExternalIdentityService;
        this.activateExternalAccountService = activateExternalAccountService;
        this.getAuthenticatedUserService = getAuthenticatedUserService;
        this.sessionManager = sessionManager;
        this.cookies = externalAuthenticationCookies;
        // AA09: Google sign-in attempts (optional in test doubles).
        this.securityEventRecorder = securityEventRecorder;

        for (const method of [
            'getPendingRegistration',
            'completeRegistration',
            'startActivation',
            'getLinkStatus',
            'startLogin',
            'startLink',
            'callback'
        ]) {
            this[method] = this[method].bind(this);
        }
    }

    async #beginFlow(res, flow) {
        const { authorizationUrl, state, nonce, codeVerifier } =
            await this.beginExternalAuthenticationService.execute();

        this.cookies.saveFlow(res, { ...flow, state, nonce, codeVerifier });

        return authorizationUrl;
    }

    async #activeSessionUser(req) {
        const session = await this.sessionManager.verify(req);

        if (!session) {
            return null;
        }

        const user = await this.getAuthenticatedUserService.execute(session.sub);

        return user?.active ? user : null;
    }

    getPendingRegistration(req, res) {
        const identity = this.cookies.readPendingRegistration(req);

        res.set('Cache-Control', 'no-store');

        if (!identity) {
            return res.status(401).json({ code: 'expired' });
        }

        return res.json({ name: identity.name, email: identity.email });
    }

    async completeRegistration(req, res) {
        if (!hasValidOrigin(req)) {
            return res.status(403).json({ code: 'invalid_origin' });
        }

        const identity = this.cookies.readPendingRegistration(req);

        if (!identity) {
            return res.status(401).json({ code: 'expired' });
        }

        try {
            const { user } = await this.registerExternalCustomerService.execute({
                identity,
                phoneNumber: req.body?.phoneNumber
            });

            this.cookies.clearPendingRegistration(res);

            // The provider verified the identity, so the account is active and
            // the user is signed in at once (same session as any login).
            this.sessionManager.issue(res, user);

            return res.status(201).json({
                success: true,
                activationRequired: false
            });
        } catch (error) {
            if (error instanceof ValidationError && error.reason === 'invalid_phone') {
                return res.status(400).json({ code: 'invalid_phone' });
            }

            if (error instanceof ConflictError && error.reason === 'account_exists') {
                this.cookies.clearPendingRegistration(res);
                return res.status(409).json({ code: 'account_exists' });
            }

            console.error('Google registration:', error.message);
            return res.status(500).json({ code: 'registration_failed' });
        }
    }

    // AA07: the invitation is checked here but only consumed after the Google login.
    async startActivation(req, res, next) {
        if (!hasValidOrigin(req)) {
            return res.status(403).json({ code: 'invalid_origin' });
        }

        try {
            const invitationTokenHash =
                await this.activateExternalAccountService.prepare(req.body?.token);

            const authorizationUrl = await this.#beginFlow(res, {
                mode: FLOW_MODES.ACTIVATE,
                invitationTokenHash
            });

            return res.json({ authorizationUrl });
        } catch (error) {
            return next(error);
        }
    }

    async getLinkStatus(req, res) {
        try {
            const user = await this.#activeSessionUser(req);

            if (!user) {
                return res.status(401).json({ error: 'Sessão inválida.' });
            }

            return res.json(await this.getExternalIdentityLinkStatusService.execute(user.id));
        } catch (error) {
            console.error('Google status:', error.message);

            return res.status(500).json({
                error: 'Não foi possível consultar a associação Google.'
            });
        }
    }

    async startLogin(req, res) {
        try {
            return res.redirect(302, await this.#beginFlow(res, { mode: FLOW_MODES.LOGIN }));
        } catch (error) {
            console.error('Google login start:', error.message);
            return redirectLoginError(res, 'google_unavailable');
        }
    }

    // Already protected by the CSRF middleware.
    async startLink(req, res) {
        try {
            const user = await this.#activeSessionUser(req);

            if (!user) {
                return res.status(401).json({
                    error: 'Sessão inválida.',
                    code: 'link_session_expired'
                });
            }

            await this.startExternalIdentityLinkService.execute(user.id);

            const authorizationUrl = await this.#beginFlow(res, {
                mode: FLOW_MODES.LINK,
                userId: user.id
            });

            return res.json({ authorizationUrl });
        } catch (error) {
            if (error instanceof ConflictError && error.reason === 'google_already_linked') {
                return res.status(409).json({
                    error: 'A conta já tem Google associado.',
                    code: 'google_already_linked'
                });
            }

            console.error('Google link start:', error.message);

            return res.status(500).json({
                error: 'Não foi possível iniciar a associação.',
                code: 'google_link_failed'
            });
        }
    }

    async callback(req, res) {
        let mode = null;

        try {
            const flow = this.cookies.consumeFlow(req, res);
            mode = flow.mode;

            const result = await this.completeExternalAuthenticationService.execute({
                callbackPath: req.originalUrl,
                state: flow.state,
                nonce: flow.nonce,
                codeVerifier: flow.codeVerifier
            });

            if (result.refused) {
                if (mode === FLOW_MODES.LOGIN) {
                    this.#recordLogin(req, { code: result.cancelled ? 'google_login_cancelled' : 'google_auth_failed' });
                }

                return this.#redirectRefusal(res, mode, result.cancelled);
            }

            switch (mode) {
                case FLOW_MODES.LINK:
                    return await this.#completeLink(req, res, flow, result.identity);
                case FLOW_MODES.ACTIVATE:
                    return await this.#completeActivation(res, flow, result.identity);
                case FLOW_MODES.LOGIN:
                    return await this.#completeLogin(req, res, result.identity);
                default:
                    return redirectLoginError(res, 'invalid_google_flow');
            }
        } catch (error) {
            console.error('Google callback:', error.message);

            if (mode === FLOW_MODES.ACTIVATE) {
                return redirectTo(res, '/activate-account?error=google_activation_failed');
            }

            if (mode === FLOW_MODES.LINK) {
                return redirectLinkResult(res, 'error', 'google_link_failed');
            }

            this.#recordLogin(req, { code: 'google_auth_failed' });

            return redirectLoginError(res, 'google_auth_failed');
        }
    }

    // AA09: a Google sign-in, successful only with a user. Never the email.
    #recordLogin(req, { user = null, code = null }) {
        this.securityEventRecorder?.recordAuthentication(req, {
            action: 'LOGIN_GOOGLE',
            status: user ? 200 : 401,
            userId: user?.id ?? null,
            roles: user?.roles ?? [],
            code
        });
    }

    #redirectRefusal(res, mode, cancelled) {
        if (mode === FLOW_MODES.ACTIVATE) {
            return redirectTo(
                res,
                cancelled
                    ? '/activate-account?error=google_activation_cancelled'
                    : '/activate-account?error=google_activation_failed'
            );
        }

        if (mode === FLOW_MODES.LINK) {
            return redirectLinkResult(
                res,
                'error',
                cancelled ? 'google_link_cancelled' : 'google_link_failed'
            );
        }

        return redirectLoginError(
            res,
            cancelled ? 'google_login_cancelled' : 'google_auth_failed'
        );
    }

    async #completeLink(req, res, flow, identity) {
        // The link must finish in the same session that started it.
        const session = await this.sessionManager.verify(req);

        if (!session || session.sub !== flow.userId) {
            return redirectLoginError(res, 'link_session_expired');
        }

        const { outcome } = await this.linkExternalIdentityService.execute({
            userId: session.sub,
            identity
        });

        if (outcome === LINK.ACCOUNT_UNAVAILABLE) {
            return redirectLoginError(res, 'link_session_expired');
        }

        const [type, code] = LINK_RESULTS[outcome];

        return redirectLinkResult(res, type, code);
    }

    // AA07: activates the account only if the Google identity is the invited one.
    async #completeActivation(res, flow, identity) {
        try {
            await this.activateExternalAccountService.complete(flow.invitationTokenHash, identity);
        } catch (error) {
            const code = error.reason === ActivateExternalAccountService.IDENTITY_MISMATCH
                ? 'identity_mismatch'
                : 'invalid_invitation';

            return redirectTo(res, `/activate-account?error=${code}`);
        }

        // No session: the user logs in afterwards.
        return redirectTo(res, '/login?activated=google');
    }

    async #completeLogin(req, res, identity) {
        const { outcome, user } = await this.loginWithExternalIdentityService.execute(identity);

        if (outcome === LOGIN.REGISTRATION_REQUIRED) {
            this.#recordLogin(req, { code: 'registration_required' });
            this.cookies.savePendingRegistration(res, identity);
            return redirectTo(res, '/register?google=1');
        }

        if (outcome !== LOGIN.AUTHENTICATED) {
            this.#recordLogin(req, { code: LOGIN_ERRORS[outcome] ?? 'google_auth_failed' });
            return redirectLoginError(res, LOGIN_ERRORS[outcome]);
        }

        // Same secure session as the local login.
        this.sessionManager.issue(res, user);
        this.#recordLogin(req, { user });

        return redirectTo(res, '/account');
    }
}

module.exports = GoogleAuthController;
