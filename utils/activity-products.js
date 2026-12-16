const { normalizeProduct, notificationOriginAliases } = require('./notification-products');

function normalizeActivity(activity) {
    const normalized = { ...activity };
    if ('origin' in normalized) normalized.origin = normalizeProduct(normalized.origin);
    for (const field of ['context', 'resourceMeta']) {
        const metadata = activity[field];
        if (metadata && typeof metadata === 'object' && !Array.isArray(metadata) && 'product' in metadata) {
            normalized[field] = { ...metadata, product: normalizeProduct(metadata.product) };
        }
    }
    return normalized;
}

function normalizeActivityFilter(filter = {}) {
    const origin = filter.origin;
    if (typeof origin === 'string') {
        return { ...filter, origin: { $in: notificationOriginAliases(origin) } };
    }
    if (Array.isArray(origin?.$in)) {
        return { ...filter, origin: { ...origin, $in: [...new Set(origin.$in.flatMap(notificationOriginAliases))] } };
    }
    return filter;
}

module.exports = { normalizeActivity, normalizeActivityFilter };
