const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const products = require('../utils/notification-products');
const activityProducts = require('../utils/activity-products');
const plain = value => JSON.parse(JSON.stringify(value));

function load(relative, dependencies) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', relative), 'utf8'), {
        module, exports: module.exports,
        console: { log() {}, warn() {}, error() {} },
        require(name) {
            if (name in dependencies) return dependencies[name];
            if (name.includes('activity-maps/')) return {};
            throw new Error(`Unexpected dependency: ${name}`);
        },
    });
    return module.exports;
}

test('normalizes activity metadata without modifying request contents or the input object', () => {
    const input = { origin: 'aim', context: { product: 'AIM', actionType: 'read' },
        resourceMeta: { product: 'assetinventory', resourceId: 'asset-1' },
        raw: { body: { origin: 'vm' }, originalUrl: '/aim/api/assets' } };
    const result = activityProducts.normalizeActivity(input);
    assert.equal(result.origin, 'assetiq');
    assert.equal(result.context.product, 'assetiq');
    assert.equal(result.resourceMeta.product, 'assetiq');
    assert.deepEqual(result.raw, input.raw);
    assert.equal(input.origin, 'aim');
    assert.equal(input.resourceMeta.product, 'assetinventory');
    assert.deepEqual(activityProducts.normalizeActivity(result), result);
    assert.deepEqual(activityProducts.normalizeActivity({ origin: 'auth', context: null }), { origin: 'auth', context: null });
});

test('activity filters support canonical and legacy origins with other criteria preserved', () => {
    const filter = { origin: { $in: ['xpose', 'assetiq'] }, 'resourceMeta.actionType': 'read' };
    const normalized = activityProducts.normalizeActivityFilter(filter);
    for (const value of ['xpose', 'asm', 'assetiq', 'aim', 'assetinventory']) assert.ok(normalized.origin.$in.includes(value));
    assert.equal(normalized['resourceMeta.actionType'], 'read');
    assert.deepEqual(filter.origin.$in, ['xpose', 'assetiq']);
    assert.deepEqual(activityProducts.normalizeActivityFilter({ origin: 'auth' }).origin.$in, ['auth']);
});

test('queued activity stores and forwards canonical origins for all four products', async () => {
    for (const [old, slug] of [['vm', 'unirisk'], ['asm', 'xpose'], ['aim', 'assetiq'], ['apt', 'strike'],
        ['unirisk', 'unirisk'], ['xpose', 'xpose'], ['assetiq', 'assetiq'], ['strike', 'strike']]) {
        const rawLogs = [], activities = [], forwarded = [], parsed = [];
        let handler, acknowledged = 0;
        const main = load('workers/activity/worker.js', {
            '../../utils/activity-products': activityProducts,
            '../../services/rabbitmq.service': { mqbroker: {
                async consume(exchange, routingKey, callback) { handler = callback; },
                async publish(...args) { forwarded.push(args[2]); },
            } },
            '../../models/connectDb': {},
            '../../models/activityLog.model': { async create(doc) { rawLogs.push(doc); } },
            '../../services/activity.service': {
                parseActivity(endpoint) { parsed.push(endpoint); return 'Viewed report'; },
                async createActivity(orgId, activity) { activities.push(activity); return { _id: 'activity-1' }; },
            },
        });
        await main();
        await handler({ type: 'access', origin: old, context: { product: old },
            resourceMeta: { product: old, actionType: 'read' },
            authContext: { orgId: 'org-1', userId: 'user-1' },
            method: 'GET', path: '/reports', body: { origin: 'user-written' },
        }, {}, { ack() { acknowledged++; } });
        assert.equal(rawLogs[0].payload.origin, slug);
        assert.equal(rawLogs[0].payload.context.product, slug);
        assert.equal(rawLogs[0].payload.resourceMeta.product, slug);
        assert.equal(activities[0].origin, slug);
        assert.equal(activities[0].resourceMeta.product, slug);
        assert.equal(forwarded[0].origin, slug);
        assert.equal(forwarded[0].body.origin, 'user-written');
        assert.equal(parsed[0], slug === 'unirisk' ? '/vm/reports' : '/reports');
        assert.equal(acknowledged, 1);
    }
});

test('activity service normalizes direct writes and returns current product filter labels', async () => {
    const stored = [], queries = [];
    const chain = { sort() { return this; }, skip() { return this; }, limit() { return this; },
        then(resolve, reject) { return Promise.resolve([]).then(resolve, reject); } };
    const service = load('services/activity.service.js', {
        '../utils/activity-products': activityProducts,
        '../utils/notification-products': products,
        '../models/activity.model': {
            async create(doc) { stored.push(doc); return doc; },
            find(query) { queries.push(query); return chain; },
            async countDocuments() { return 0; }, async distinct() { return []; }, async aggregate() { return []; },
        },
    });
    await service.createActivity('org-1', { origin: 'VM', resourceMeta: { product: 'vm' }, action: 'Viewed' });
    assert.equal(stored[0].origin, 'unirisk');
    assert.equal(stored[0].resourceMeta.product, 'unirisk');
    const result = await service.getAllActivity('org-1', { origin: 'xpose' });
    assert.ok(queries[0].origin.$in.includes('asm'));
    assert.equal(queries[0].orgId, 'org-1');
    const options = plain(result.advanced_filters.find(filter => filter.key === 'origin').filters);
    assert.deepEqual(options.slice(0, 4), products.NOTIFICATION_PRODUCTS);
});

test('queued notifications send canonical origins and product context to delivery and storage', async () => {
    for (const [old, slug] of [['vm', 'unirisk'], ['asm', 'xpose'], ['assetinventory', 'assetiq'], ['apt', 'strike']]) {
        const forwarded = [], stored = [];
        let handler;
        const main = load('workers/notification.worker.js', {
            '../utils/notification-products': products,
            '../services/rabbitmq.service': { mqbroker: {
                async consume(exchange, routingKey, callback) { handler = callback; },
                async publish(...args) { forwarded.push(args[2]); },
            } },
            '../models/connectDb': {}, '../services/org.resolver': {},
            '../services/notification.service': { async createNotification(orgId, notification) { stored.push(notification); return { _id: 'notification-1' }; } },
        });
        await main();
        await handler({ orgId: 'org-1', origin: old, event_key: `${old}.scan.completed`, store: true,
            channels: ['email'], userIds: ['user-1'], context: { product: old },
            notification: { origin: old, title: 'Scan completed' },
        }, {}, { ack() {} });
        assert.equal(forwarded[0].origin, slug);
        assert.equal(forwarded[0].notification.origin, slug);
        assert.equal(forwarded[0].context.product, slug);
        assert.equal(stored[0].origin, slug);
        assert.equal(stored[0].context.product, slug);
        assert.equal(stored[0].event_key, `${slug}.scan.completed`);
    }
});
