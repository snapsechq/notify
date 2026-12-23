const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const products = require('../utils/notification-products');

function service() {
    const queries = [];
    const chain = { sort() { return this; }, skip() { return this; }, limit() { return this; }, async lean() { return []; } };
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../services/notification.service.js'), 'utf8'), {
        module, exports: module.exports, console,
        require(name) {
            if (name === '../utils/notification-products') return products;
            if (name === '../models/notifications.model') return {
                find(query) { queries.push(query); return chain; },
                async countDocuments() { return 0; },
            };
            if (name === 'mongoose') return { Types: { ObjectId: class {} } };
            if (name === 'axios') return { post() { throw new Error('No actor requests expected for an empty result'); } };
            if (name === '../config/app.config') return { appConfig: {} };
            throw new Error(`Unexpected dependency ${name}`);
        },
    });
    return { api: module.exports, queries };
}

test('returns current product names and canonical filter values even when no notifications match', async () => {
    const { api } = service();
    const response = await api.getAllNotifications('org-1', 'user-1');
    assert.deepEqual(JSON.parse(JSON.stringify(response.filters.product)), [
        { label: 'UniRisk', value: 'unirisk' },
        { label: 'Xpose', value: 'xpose' },
        { label: 'AssetIQ', value: 'assetiq' },
        { label: 'Strike', value: 'strike' },
        { label: 'AI Agent Builder', value: 'automation' },
        { label: 'Auth', value: 'auth' },
    ]);
    assert.equal(response.total, 0);
});

test('API-provided filter values retain origin filtering and unread scope', async () => {
    const { api, queries } = service();
    const { filters } = await api.getAllNotifications('org-1', 'user-1');
    const xpose = filters.product.find(option => option.label === 'Xpose');
    await api.getAllNotifications('org-1', 'user-1', { origin: xpose.value, unread: true });
    const query = queries.at(-1);
    assert.equal(query.origin, 'xpose');
    assert.equal(query.orgId, 'org-1');
    assert.equal(query.userIds, 'user-1');
    assert.equal(query.seenBy.$ne, 'user-1');
    assert.equal('unread' in query, false);
});

for (const [label, origin] of [['AI Agent Builder', 'automation'], ['Auth', 'auth']]) {
    test(`${label} filter uses its service origin and retains organization and user scope`, async () => {
        const { api, queries } = service();
        const { filters } = await api.getAllNotifications('org-1', 'user-1');
        const option = filters.product.find(product => product.label === label);
        assert.equal(option.value, origin);
        await api.getAllNotifications('org-1', 'user-1', { origin: option.value });
        assert.deepEqual({ ...queries.at(-1) }, { orgId: 'org-1', userIds: 'user-1', origin });
    });
}
