const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeNotification, normalizeEventKey, notificationOriginAliases } = require('../utils/notification-products');

test('canonicalizes queued legacy keys and metadata while preserving suffixes and notification data', () => {
    for (const [old, slug] of [['vm', 'unirisk'], ['asm', 'xpose'], ['aim', 'assetiq'], ['apt', 'strike']]) {
        const notification = { event_key: `${old}.exposure.created`, origin: old,
            context: { product: old, action: 'created', resourceItemId: 'item-1' },
            seenBy: ['user-a'], orgId: 'org-a', target: { url: '/existing/link' } };
        const normalized = normalizeNotification(notification);
        assert.equal(normalized.event_key, `${slug}.exposure.created`);
        assert.equal(normalized.origin, slug);
        assert.equal(normalized.context.product, slug);
        assert.equal(normalized.context.resourceItemId, 'item-1');
        assert.deepEqual(normalized.seenBy, ['user-a']);
        assert.deepEqual(normalized.target, notification.target);
        assert.equal(notification.origin, old);
        assert.equal(notification.context.product, old);
        assert.deepEqual(normalizeNotification(normalized), normalized);
    }
});

test('preserves unrelated/malformed keys and notification fields', () => {
    for (const value of [null, undefined, 12, 'auth.user.created', 'was.integration.created', 'vm', 'vmware.asset.created']) {
        assert.equal(normalizeEventKey(value), value);
    }
    assert.deepEqual(normalizeNotification({ title: 'legacy' }), { title: 'legacy' });
    assert.deepEqual(normalizeNotification({ context: null }), { context: null });
});

test('canonical product filters include legacy origins during rollout', () => {
    assert.ok(notificationOriginAliases('xpose').includes('asm'));
    assert.ok(notificationOriginAliases('assetiq').includes('assetinventory'));
    assert.ok(notificationOriginAliases('vm').includes('unirisk'));
    assert.ok(notificationOriginAliases('strike').includes('apt'));
    assert.deepEqual(notificationOriginAliases('mentions'), ['mentions']);
});
