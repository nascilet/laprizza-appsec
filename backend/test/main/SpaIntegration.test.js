'use strict';

// WEB01 - SPA Setup and Integration: the back-end side of the contract used by
// the single-page application (public health check, documented API, error
// responses without internal details, documented configuration without secrets).

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const request = require('supertest');
const YAML = require('yaml');

const { buildContainer } = require('../../src/main/container');
const createApp = require('../../src/main/app');
const errorHandler = require('../../src/presentation/middleware/error.middleware');

const ValidationError = require('../../src/application/errors/ValidationError');
const NotFoundError = require('../../src/application/errors/NotFoundError');
const TooManyRequestsError = require('../../src/application/errors/TooManyRequestsError');

const BACKEND_DIR = path.resolve(__dirname, '..', '..');
const REPO_DIR = path.resolve(BACKEND_DIR, '..');

const TEST_ENV = {
    SMTP_HOST: 'localhost',
    SMTP_PORT: '1025',
    SMTP_USER: 'test-user',
    SMTP_PASS: 'test-password',
    EMAIL_FROM: 'LaPrizza <test@example.com>',
    FRONTEND_URL: 'http://localhost:4200',
    JWT_SECRET: 'web01-test-secret'
};

function fakeResponse() {
    return {
        statusCode: null,
        headers: {},
        body: null,
        status(code) { this.statusCode = code; return this; },
        set(name, value) { this.headers[name] = value; return this; },
        json(body) { this.body = body; return this; }
    };
}

describe('WEB01 - Back-end contract used by the SPA', () => {
    let app;
    const previousEnv = {};

    before(() => {
        for (const [key, value] of Object.entries(TEST_ENV)) {
            previousEnv[key] = process.env[key];
            process.env[key] = process.env[key] || value;
        }

        app = createApp(buildContainer());
    });

    after(() => {
        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    });

    describe('health check used at SPA start-up', () => {
        test('answers GET /api/health with the JSON the SPA expects', async () => {
            const response = await request(app).get('/api/health');

            assert.equal(response.status, 200);
            assert.match(response.headers['content-type'], /application\/json/);
            assert.deepEqual(response.body, { status: 'OK', message: 'LaPrizza Backend is running' });
        });

        test('is public: an invalid session cookie does not block it', async () => {
            const response = await request(app)
                .get('/api/health')
                .set('Cookie', 'laprizza_session=invalid');

            assert.equal(response.status, 200);
        });

        test('does not require a CSRF token or authentication for HEAD/GET', async () => {
            assert.equal((await request(app).head('/api/health')).status, 200);
        });
    });

    describe('API under the /api prefix', () => {
        test('business resources are only reachable through the back end, behind authentication', async () => {
            for (const resource of ['/api/products', '/api/customers', '/api/stock', '/api/kitchen-configurations']) {
                const response = await request(app).get(resource);
                assert.equal(response.status, 401, resource);
            }
        });

        test('the public catalogue is reachable without a session (Guest)', async () => {
            const response = await request(app).get('/api/catalogue/products');

            // Without MongoDB the request cannot be answered, but it must not be refused as unauthenticated.
            assert.notEqual(response.status, 401);
            assert.notEqual(response.status, 403);
        });

        test('a malformed JSON body is answered with 400 and a JSON message, not a stack trace', async () => {
            const response = await request(app)
                .post('/api/auth/login')
                .set('Content-Type', 'application/json')
                .send('{"email":');

            assert.equal(response.status, 400);
            assert.equal(typeof response.body.message, 'string');
            assert.ok(!/at .*\.js:\d+/.test(response.text), 'stack trace exposed');
        });
    });

    describe('API documentation', () => {
        const document = YAML.parse(fs.readFileSync(path.join(BACKEND_DIR, 'openapi.yaml'), 'utf8'));

        test('is served by the back end at /api-docs', async () => {
            const response = await request(app).get('/api-docs/');

            assert.equal(response.status, 200);
            assert.match(response.text, /swagger/i);
        });

        test('is a valid OpenAPI 3 document', () => {
            assert.match(document.openapi, /^3\./);
            assert.ok(document.info?.title);
            assert.ok(Object.keys(document.paths).length > 0);
        });

        test('documents the endpoints the SPA shell depends on', () => {
            const paths = Object.keys(document.paths).map(p => p.replace(/^\/api/, ''));

            for (const required of ['/health', '/auth/login', '/auth/logout', '/auth/csrf', '/users/me']) {
                assert.ok(paths.includes(required), `${required} is not documented`);
            }
        });
    });

    describe('error responses (shared by every page of the SPA)', () => {
        test('unexpected errors become a generic 500 message without internal details', () => {
            const res = fakeResponse();
            const originalError = console.error;
            console.error = () => {};

            try {
                errorHandler(new Error('connect ECONNREFUSED 10.0.0.5:27017 password=secret'), {}, res, () => {});
            } finally {
                console.error = originalError;
            }

            assert.equal(res.statusCode, 500);
            assert.deepEqual(res.body, { message: 'Ocorreu um erro interno no servidor.' });
        });

        test('validation errors keep the field details so the SPA can show them next to the fields', () => {
            const error = new ValidationError('Dados inválidos.');
            error.details = [{ field: 'name', message: 'O nome é obrigatório.' }];
            const res = fakeResponse();

            errorHandler(error, {}, res, () => {});

            assert.equal(res.statusCode, 400);
            assert.deepEqual(res.body.details, error.details);
        });

        test('not found errors are answered with 404 and their message', () => {
            const res = fakeResponse();

            errorHandler(new NotFoundError('Produto não encontrado.'), {}, res, () => {});

            assert.equal(res.statusCode, 404);
            assert.equal(res.body.message, 'Produto não encontrado.');
        });

        test('throttling errors tell the SPA when it may retry', () => {
            const error = new TooManyRequestsError('Demasiadas tentativas.');
            error.retryAfterSeconds = 120;
            const res = fakeResponse();

            errorHandler(error, {}, res, () => {});

            assert.equal(res.statusCode, 429);
            assert.equal(res.headers['Retry-After'], '120');
        });
    });

    describe('environment configuration', () => {
        // Variables set by infra/docker-compose.yml itself, or only meaningful to the runtime.
        const PROVIDED_BY_THE_RUNTIME = new Set(['MONGODB_URI', 'PORT', 'PLANNING_SERVICE_URL', 'NODE_ENV']);

        function sourceFiles(dir) {
            return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) return sourceFiles(full);
                return entry.name.endsWith('.js') ? [full] : [];
            });
        }

        function variablesUsedByTheBackend() {
            const names = new Set();

            for (const file of sourceFiles(path.join(BACKEND_DIR, 'src'))) {
                const code = fs.readFileSync(file, 'utf8');

                if (!code.includes('process.env')) {
                    continue;
                }

                for (const match of code.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) {
                    names.add(match[1]);
                }

                // const { SMTP_HOST, ... } = process.env;
                for (const match of code.matchAll(/\{([^{}]+)\}\s*=\s*process\.env/g)) {
                    for (const name of match[1].match(/[A-Z][A-Z0-9_]{2,}/g) ?? []) {
                        names.add(name);
                    }
                }

                // requiredEnv('GOOGLE_CLIENT_ID'), positiveNumber('INVITATION_EXPIRY_HOURS', ...)
                for (const match of code.matchAll(/\(\s*'([A-Z][A-Z0-9]*_[A-Z0-9_]+)'/g)) {
                    names.add(match[1]);
                }
            }

            return names;
        }

        function documentedIn(file) {
            const text = fs.readFileSync(path.join(REPO_DIR, file), 'utf8');
            return new Set([...text.matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map(match => match[1]));
        }

        test('every variable read by the back end is documented in an .env.example file', () => {
            const documented = new Set([
                ...documentedIn('infra/.env.example'),
                ...documentedIn('backend/.env.example')
            ]);

            const undocumented = [...variablesUsedByTheBackend()]
                .filter(name => !documented.has(name) && !PROVIDED_BY_THE_RUNTIME.has(name))
                .sort();

            assert.deepEqual(undocumented, []);
        });

        test('the example files contain no secret values', () => {
            const secretNames = /(SECRET|PASSWORD|PASS|TOKEN|CLIENT_SECRET)$/;

            for (const file of ['infra/.env.example', 'backend/.env.example']) {
                const text = fs.readFileSync(path.join(REPO_DIR, file), 'utf8');

                for (const [, name, value] of text.matchAll(/^([A-Z][A-Z0-9_]+)=(.*)$/gm)) {
                    if (secretNames.test(name)) {
                        // Empty or an obvious placeholder, never a usable value.
                        assert.match(value.trim(), /^(|replace-with-[a-z0-9-]+|[A-Z_]+)$/, `${file}: ${name} has a value`);
                    }
                }
            }
        });

        test('real .env files are ignored by git and none is versioned', () => {
            for (const file of ['backend/.env', 'infra/.env', 'planning-service/.env']) {
                // git check-ignore exits with 0 when the path is ignored.
                execFileSync('git', ['check-ignore', '-q', file], { cwd: REPO_DIR });
            }

            const tracked = execFileSync('git', ['ls-files'], { cwd: REPO_DIR, encoding: 'utf8' })
                .split('\n')
                .filter(file => /(^|\/)\.env$/.test(file));

            assert.deepEqual(tracked, []);
        });
    });
});
