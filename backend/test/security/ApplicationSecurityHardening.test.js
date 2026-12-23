const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const request = require('supertest');

const { buildContainer } = require('../../src/main/container');
const createApp = require('../../src/main/app');
const { apiDocsEnabled } = require('../../src/main/app');
const { API_HEADERS, HSTS } = require('../../src/presentation/middleware/securityHeaders.middleware');
const {
    PURPOSES,
    masterSecret,
    deriveKey
} = require('../../src/presentation/security/crypto/secretKeys');
const ExternalAuthenticationCookies = require(
    '../../src/presentation/security/ExternalAuthenticationCookies'
);

const STRONG_SECRET = crypto.randomBytes(32).toString('hex');

// The email adapters validate their SMTP and link configuration when constructed.
function configureTestEnvironment() {
    Object.assign(process.env, {
        SMTP_HOST: process.env.SMTP_HOST || 'localhost',
        SMTP_PORT: process.env.SMTP_PORT || '1025',
        SMTP_USER: process.env.SMTP_USER || 'test-user',
        SMTP_PASS: process.env.SMTP_PASS || 'test-password',
        EMAIL_FROM: process.env.EMAIL_FROM || 'LaPrizza <test@example.com>',
        FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:4200',
        JWT_SECRET: process.env.JWT_SECRET || 'security-hardening-test-secret'
    });
}

function cookieJar() {
    const cookies = {};

    return {
        res: {
            cookie: (name, value) => { cookies[name] = value; },
            clearCookie: () => {}
        },
        reqWith: (name, value) => ({ headers: { cookie: `${name}=${value}` } }),
        cookies
    };
}

describe('SEC-01 - HTTP security headers on the API', () => {
    let app;
    let previousTrustProxy;

    before(() => {
        configureTestEnvironment();
        previousTrustProxy = process.env.TRUST_PROXY;
        process.env.TRUST_PROXY = '1';
        app = createApp(buildContainer());
    });

    after(() => {
        if (previousTrustProxy === undefined) {
            delete process.env.TRUST_PROXY;
        } else {
            process.env.TRUST_PROXY = previousTrustProxy;
        }
    });

    test('every hardening header is sent on an API response', async () => {
        const response = await request(app).get('/api/health');

        assert.equal(response.status, 200);

        for (const [name, value] of Object.entries(API_HEADERS)) {
            assert.equal(response.headers[name.toLowerCase()], value, name);
        }
    });

    test('the headers are also sent on errors (unknown route)', async () => {
        const response = await request(app).get('/api/does-not-exist');

        assert.equal(response.headers['x-content-type-options'], 'nosniff');
        assert.match(response.headers['content-security-policy'], /default-src 'none'/);
    });

    test('SEC-11: an unknown API route answers JSON, without echoing the path', async () => {
        const response = await request(app).delete('/api/no-such-route/<script>');

        assert.equal(response.status, 404);
        assert.match(response.headers['content-type'], /application\/json/);
        assert.deepEqual(response.body, { message: 'Recurso não encontrado.' });
        assert.doesNotMatch(response.text, /no-such-route|script/);
    });

    test('SEC-12: a NUL character in a search, a path or a body is refused with 400', async () => {
        const search = await request(app).get('/api/catalogue/products?name=a%00b');
        const path = await request(app).get('/api/catalogue/products/a%00b');
        const body = await request(app)
            .post('/api/auth/login')
            .set('Content-Type', 'application/json')
            .send('{"email":"a\\u0000@b.pt","password":"x"}');

        for (const response of [search, path, body]) {
            assert.equal(response.status, 400);
            assert.match(response.headers['content-type'], /application\/json/);
        }
    });

    test('SEC-13: a validation error names the field but does not echo the value', async () => {
        const response = await request(app)
            .post('/api/auth/login')
            .set('Content-Type', 'application/json')
            .send({ email: '<script>alert(1)</script>', password: 'x' });

        assert.equal(response.status, 400);
        assert.doesNotMatch(response.text, /script/i);
    });

    test('SEC-13: a pattern rule does not echo the rejected value', () => {
        const Joi = require('joi');
        const validate = require('../../src/presentation/middleware/validate.middleware');
        const middleware = validate({ body: Joi.object({ id: Joi.string().pattern(/^[a-z]+$/) }) });
        let sent = null;
        const res = { status: () => ({ json: body => { sent = body; } }) };

        middleware({ body: { id: '<scrIpt>alert(1);</scRipt>' } }, res, () => {});

        assert.deepEqual(sent.details, ['"id" has an invalid format']);
    });

    test('the framework is not announced', async () => {
        const response = await request(app).get('/api/health');

        assert.equal(response.headers['x-powered-by'], undefined);
    });

    test('HSTS is sent only over HTTPS', async () => {
        const plain = await request(app).get('/api/health');
        const secure = await request(app).get('/api/health').set('X-Forwarded-Proto', 'https');

        assert.equal(plain.headers['strict-transport-security'], undefined);
        assert.equal(secure.headers['strict-transport-security'], HSTS);
    });

    test('a JSON body over 100 kB is rejected', async () => {
        const response = await request(app)
            .post('/api/auth/login')
            .set('Content-Type', 'application/json')
            .send(JSON.stringify({ email: 'a@b.pt', password: 'x'.repeat(110 * 1024) }));

        assert.equal(response.status, 413);
    });
});

describe('SEC-02 - API documentation in production', () => {
    test('is served outside production', () => {
        assert.equal(apiDocsEnabled({ NODE_ENV: 'development' }), true);
        assert.equal(apiDocsEnabled({}), true);
    });

    test('is not served in production by default', () => {
        assert.equal(apiDocsEnabled({ NODE_ENV: 'production' }), false);
    });

    test('is served in production only when enabled on purpose', () => {
        assert.equal(apiDocsEnabled({ NODE_ENV: 'production', API_DOCS_ENABLED: 'true' }), true);
        assert.equal(apiDocsEnabled({ NODE_ENV: 'production', API_DOCS_ENABLED: '1' }), false);
    });
});

describe('SEC-03 - Session secret and key separation', () => {
    test('a missing secret is refused', () => {
        assert.throws(() => masterSecret({}), /JWT_SECRET/);
    });

    test('production refuses a short secret', () => {
        assert.throws(
            () => masterSecret({ NODE_ENV: 'production', JWT_SECRET: 'short-secret' }),
            /32 bytes/
        );
    });

    test('production refuses the placeholder of .env.example', () => {
        assert.throws(
            () => masterSecret({
                NODE_ENV: 'production',
                JWT_SECRET: 'replace-with-output-of-openssl-rand-hex-32'
            }),
            /exemplo/
        );
    });

    test('production accepts a 256-bit random secret', () => {
        assert.equal(masterSecret({ NODE_ENV: 'production', JWT_SECRET: STRONG_SECRET }), STRONG_SECRET);
    });

    test('each purpose has its own key, none equal to the master secret', () => {
        const env = { JWT_SECRET: STRONG_SECRET };
        const csrf = deriveKey(PURPOSES.CSRF_TOKEN, 32, env);
        const oidc = deriveKey(PURPOSES.OIDC_FLOW_COOKIE, 32, env);

        assert.equal(csrf.length, 32);
        assert.notDeepEqual(csrf, oidc);
        assert.notDeepEqual(csrf, Buffer.from(STRONG_SECRET));
        assert.deepEqual(deriveKey(PURPOSES.CSRF_TOKEN, 32, env), csrf);
    });

    test('an unknown purpose is refused', () => {
        assert.throws(() => deriveKey('laprizza/other', 32, { JWT_SECRET: STRONG_SECRET }), /desconhecida/);
    });
});

describe('SEC-04 - Integrity of the encrypted OAuth flow cookie', () => {
    const FLOW = { state: 's', nonce: 'n', codeVerifier: 'v', mode: 'login' };

    before(configureTestEnvironment);

    function sealedFlow() {
        const cookies = new ExternalAuthenticationCookies();
        const jar = cookieJar();

        cookies.saveFlow(jar.res, FLOW);

        return { cookies, jar, value: jar.cookies.laprizza_google_flow };
    }

    test('a sealed flow is read back', () => {
        const { cookies, jar, value } = sealedFlow();

        const flow = cookies.consumeFlow(jar.reqWith('laprizza_google_flow', value), jar.res);

        assert.equal(flow.state, 's');
        assert.equal(flow.codeVerifier, 'v');
    });

    test('a modified ciphertext is rejected', () => {
        const { cookies, jar, value } = sealedFlow();
        const bytes = Buffer.from(value, 'base64url');
        bytes[bytes.length - 1] ^= 0x01;

        assert.throws(() => cookies.consumeFlow(
            jar.reqWith('laprizza_google_flow', bytes.toString('base64url')),
            jar.res
        ));
    });

    test('a value made of a header only is rejected', () => {
        const { cookies, jar, value } = sealedFlow();
        const headerOnly = Buffer.from(value, 'base64url').subarray(0, 28).toString('base64url');

        assert.throws(
            () => cookies.consumeFlow(jar.reqWith('laprizza_google_flow', headerOnly), jar.res),
            /inválido/
        );
    });
});
