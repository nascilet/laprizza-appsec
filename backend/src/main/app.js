'use strict';

const fs = require('node:fs');
const path = require('node:path');

const express = require('express');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');

const healthRoutes = require('../presentation/routes/health.routes');
const errorHandler = require('../presentation/middleware/error.middleware');
const correlation = require('../presentation/middleware/correlation.middleware');
const securityHeaders = require('../presentation/middleware/securityHeaders.middleware');
const rejectNullBytes = require('../presentation/middleware/nullBytes.middleware');
const registerRoutes = require('../presentation/http/routes');

const OPENAPI_PATH = path.join(__dirname, '..', '..', 'openapi.yaml');

function loadOpenApiDocument() {
    return YAML.parse(fs.readFileSync(OPENAPI_PATH, 'utf8'));
}

// No I/O besides reading the OpenAPI document, so tests can build it without
// MongoDB or an HTTP server.
// Number of reverse proxies in front of the back end (TRUST_PROXY), so req.ip
// is the client's address for rate limits and security events.
function trustProxySetting(value = process.env.TRUST_PROXY) {
    if (!value) {
        return false;
    }

    return /^\d+$/.test(value) ? Number(value) : value;
}

// SEC-02 (OWASP Top 10:2025 A02): the interactive API documentation maps every endpoint,
// so production serves it only when API_DOCS_ENABLED=true is set on purpose.
function apiDocsEnabled(env = process.env) {
    return env.NODE_ENV !== 'production' || env.API_DOCS_ENABLED === 'true';
}

function createApp(container) {
    const app = express();

    app.set('trust proxy', trustProxySetting());

    // SEC-01: do not announce the framework in an X-Powered-By header.
    app.disable('x-powered-by');

    // Explicit body limit (Express default), so a change of default cannot
    // silently accept larger bodies.
    app.use(express.json({ limit: '100kb' }));

    // SEC-01: hardening headers on every API response, errors included.
    app.use('/api', securityHeaders);

    // SEC-12: NUL characters are refused before any controller or query.
    app.use('/api', rejectNullBytes);

    // AA09: correlation identifier of every API request (ADR-0037). After the
    // body parser, whose stream callbacks would otherwise leave the context.
    app.use('/api', correlation);

    // AA04: API responses may hold protected data, so the browser must not keep
    // them (going back after logout must not reveal them). Public assets such as
    // product images set their own caching policy.
    app.use('/api', (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });

    // Public health check: no authentication or CSRF token required.
    app.use('/api', healthRoutes);

    app.use('/api', container.resolve('csrfMiddleware').protect);

    registerRoutes(app, container.cradle);

    // SEC-11: an unknown API route answers JSON like every other API error,
    // instead of Express's HTML page (which also echoes the requested path).
    app.use('/api', (req, res) => {
        res.status(404).json({ message: 'Recurso não encontrado.' });
    });

    if (apiDocsEnabled()) {
        app.use(
            '/api-docs',
            swaggerUi.serve,
            swaggerUi.setup(loadOpenApiDocument())
        );
    }

    app.use(errorHandler);

    return app;
}

module.exports = createApp;
module.exports.trustProxySetting = trustProxySetting;
module.exports.apiDocsEnabled = apiDocsEnabled;
