'use strict';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const request = require('supertest');

const { startFullApp, createLocalUser, cookieFrom, PASSWORD } = require('../helpers/fullApp');
const KitchenConfigurationModel = require('../../src/infrastructure/database/models/KitchenConfigurationModel');
const { ROLES } = require('../../src/domain/user/Role');

const SEED = require(
    '../../src/infrastructure/database/seed-data/kitchen-configurations/laprizza-kitchen-conf-b.json'
);

describe('Kitchen configuration identity', () => {
    let fullApp;
    let cookie;
    let csrf;

    const call = (method, path, body) => {
        const pending = request(fullApp.app)[method](`/api/kitchen-configurations${path}`)
            .set('Cookie', cookie)
            .set('X-CSRF-Token', csrf);

        return body ? pending.send(body) : pending;
    };
    const importDocument = (overrides = {}) =>
        call('post', '/import', { content: { ...structuredClone(SEED), ...overrides } });

    before(async () => {
        fullApp = await startFullApp();

        const manager = await createLocalUser({ roles: [ROLES.MANAGER] });
        const login = await request(fullApp.app)
            .post('/api/auth/login')
            .send({ email: manager.email, password: PASSWORD });

        cookie = cookieFrom(login, 'laprizza_session');
        csrf = (await request(fullApp.app).get('/api/auth/csrf').set('Cookie', cookie)).body.csrfToken;
    }, { timeout: 120000 });

    after(() => fullApp?.stop());

    beforeEach(() => KitchenConfigurationModel.deleteMany({}));

    test('an import keeps the code of the document, and a taken code gets a suffix', async () => {
        const first = await importDocument();
        assert.equal(first.status, 201, JSON.stringify(first.body));
        assert.equal(first.body.code, SEED.id);
        assert.equal(first.body.content.id, SEED.id);
        assert.equal(first.body.id, undefined);

        const second = await importDocument({ name: 'Another kitchen' });
        assert.equal(second.body.code, `${SEED.id}-2`);
        assert.equal(second.body.content.id, `${SEED.id}-2`);

        assert.equal((await call('get', `/${SEED.id}`)).body.name, SEED.name);
    });

    test('a document without a valid code is identified by its name', async () => {
        const created = await call('post', '', {
            name: 'Cozinha São João',
            content: { ...structuredClone(SEED), id: 'not a code' }
        });

        assert.equal(created.status, 201, JSON.stringify(created.body));
        assert.equal(created.body.code, 'cozinha-sao-joao');
    });

    test('the active endpoint returns 404 until a configuration is activated', async () => {
        assert.equal((await call('get', '/active')).status, 404);

        const imported = await importDocument();
        assert.equal(imported.status, 201, JSON.stringify(imported.body));
        assert.equal((await call('get', '/active')).status, 404);

        const activated = await call('patch', `/${imported.body.code}/activate`);
        assert.equal(activated.status, 200, JSON.stringify(activated.body));

        const active = await call('get', '/active');
        assert.equal(active.status, 200, JSON.stringify(active.body));
        assert.equal(active.body.code, imported.body.code);
    });

    test('updating, activating and deleting use the same identity', async () => {
        await importDocument();

        const updated = await call('put', `/${SEED.id}`, {
            name: 'Renamed kitchen',
            content: structuredClone(SEED)
        });
        assert.equal(updated.status, 200, JSON.stringify(updated.body));
        assert.equal(updated.body.code, SEED.id);
        assert.equal(updated.body.name, 'Renamed kitchen');

        assert.equal((await call('patch', `/${SEED.id}/activate`)).body.isActive, true);
        assert.equal((await call('get', '/active')).body.code, SEED.id);
        assert.equal((await call('delete', `/${SEED.id}`)).status, 409);

        const other = await importDocument({ name: 'Another kitchen' });
        assert.equal((await call('patch', `/${other.body.code}/activate`)).status, 200);
        assert.equal((await call('delete', `/${SEED.id}`)).status, 200);
        assert.deepEqual((await call('get', '')).body.map(item => item.code), [other.body.code]);
    });

    test('a malformed code is rejected and an unknown one is not found', async () => {
        assert.equal((await call('get', '/Not_A_Code')).status, 400);
        assert.equal((await call('get', '/unknown-kitchen')).status, 404);
    });

    test('invalid asset references preserve the active configuration', async () => {
        const imported = await importDocument();
        const { code } = imported.body;
        assert.equal((await call('patch', `/${code}/activate`)).status, 200);

        const malformed = structuredClone(SEED);
        malformed.assemblyLine.models.pizzaOven = 42;

        const badImport = await call('post', '/import', { content: malformed });
        assert.equal(badImport.status, 400);
        assert.match(badImport.body.message, /assemblyLine\.models\.pizzaOven/);

        const badUpdate = await call('put', `/${code}`, { name: SEED.name, content: malformed });
        assert.equal(badUpdate.status, 400);

        malformed.id = 'legacy-layout';
        malformed.name = 'Legacy layout';
        await KitchenConfigurationModel.create({
            _id: malformed.id,
            name: malformed.name,
            content: malformed,
            isActive: false
        });
        assert.equal((await call('get', '/legacy-layout')).status, 200);
        assert.equal((await call('patch', '/legacy-layout/activate')).status, 400);

        const active = await call('get', '/active');
        assert.equal(active.status, 200);
        assert.equal(active.body.code, code);
        assert.equal(active.body.content.assemblyLine.models.pizzaOven, SEED.assemblyLine.models.pizzaOven);
    });

    test('incomplete layouts are rejected on write and activation without replacing the active layout', async () => {
        const { body: { code } } = await importDocument();
        assert.equal((await call('patch', `/${code}/activate`)).status, 200);

        const older = structuredClone(SEED);
        older.id = 'old-placements';
        older.name = 'Old placements';
        delete older.assemblyLine.placements;

        assert.equal((await call('post', '', { name: older.name, content: older })).status, 400);
        assert.equal((await call('post', '/import', { content: older })).status, 400);
        assert.equal((await call('put', `/${code}`, { name: SEED.name, content: older })).status, 400);

        await KitchenConfigurationModel.create({
            _id: older.id,
            name: older.name,
            content: older,
            isActive: false
        });
        assert.equal((await call('patch', `/${older.id}/activate`)).status, 400);

        const active = await call('get', '/active');
        assert.equal(active.status, 200);
        assert.equal(active.body.code, code);
        assert.deepEqual(active.body.content.assemblyLine.placements, SEED.assemblyLine.placements);
        assert.equal((await call('delete', `/${older.id}`)).status, 200);
    });

    test('an outdated active layout remains editable and becomes renderable after repair', async () => {
        const older = structuredClone(SEED);
        delete older.environment.decor;
        delete older.assemblyLine.placements;
        await KitchenConfigurationModel.create({
            _id: older.id,
            name: older.name,
            content: older,
            isActive: true
        });

        const notRenderable = await call('get', '/active');
        assert.equal(notRenderable.status, 409);
        assert.equal(notRenderable.body.code, 'KITCHEN_LAYOUT_INCOMPATIBLE');

        const stored = await call('get', `/${older.id}`);
        assert.equal(stored.status, 200);
        assert.deepEqual(stored.body.content, older);
        const list = await call('get', '');
        assert.equal(list.status, 200);
        assert.deepEqual(list.body.map(item => item.code), [older.id]);

        const updated = await call('put', `/${older.id}`, { name: SEED.name, content: SEED });
        assert.equal(updated.status, 200, JSON.stringify(updated.body));
        assert.equal(updated.body.isActive, true);

        const active = await call('get', '/active');
        assert.equal(active.status, 200);
        assert.equal(active.body.code, older.id);
        assert.deepEqual(active.body.content, SEED);
    });

    test('Staff can read the active configuration while management requires Manager', async () => {
        const imported = await importDocument();
        assert.equal((await call('patch', `/${imported.body.code}/activate`)).status, 200);

        const staff = await createLocalUser({ roles: [ROLES.STAFF] });
        const login = await request(fullApp.app)
            .post('/api/auth/login')
            .send({ email: staff.email, password: PASSWORD });
        const staffCookie = cookieFrom(login, 'laprizza_session');

        const active = await request(fullApp.app).get('/api/kitchen-configurations/active')
            .set('Cookie', staffCookie);
        assert.equal(active.status, 200);
        assert.equal(active.body.code, imported.body.code);
        assert.equal((await request(fullApp.app).get('/api/kitchen-configurations')
            .set('Cookie', staffCookie)).status, 403);
        assert.equal((await request(fullApp.app).get('/api/kitchen-configurations/active')).status, 401);
    });
});
