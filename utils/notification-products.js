const NOTIFICATION_PRODUCTS = [
    { label: 'UniRisk', value: 'unirisk' },
    { label: 'Xpose', value: 'xpose' },
    { label: 'AssetIQ', value: 'assetiq' },
    { label: 'Strike', value: 'strike' },
    { label: 'AI Agent Builder', value: 'automation' },
    { label: 'Auth', value: 'auth' },
];

const PRODUCT_ALIASES = {
    vm: 'unirisk', asm: 'xpose', casm: 'xpose',
    aim: 'assetiq', caim: 'assetiq', assetinventory: 'assetiq',
    'asset-inventory': 'assetiq', apt: 'strike', autopt: 'strike', 'auto-pt': 'strike',
};

function normalizeProduct(value) {
    if (typeof value !== 'string') return value;
    const key = value.toLowerCase();
    return PRODUCT_ALIASES[key] || (NOTIFICATION_PRODUCTS.some(product => product.value === key) ? key : value);
}

function normalizeEventKey(key) {
    if (typeof key !== 'string') return key;
    const dot = key.indexOf('.');
    if (dot < 1) return key;
    return normalizeProduct(key.slice(0, dot)) + key.slice(dot);
}

function normalizeNotification(notification) {
    const normalized = { ...notification };
    if ('event_key' in normalized) normalized.event_key = normalizeEventKey(normalized.event_key);
    if ('origin' in normalized) normalized.origin = normalizeProduct(normalized.origin);
    if (notification.context && typeof notification.context === 'object' && !Array.isArray(notification.context)
        && 'product' in notification.context) {
        normalized.context = { ...notification.context, product: normalizeProduct(notification.context.product) };
    }
    return normalized;
}

// During rollout, canonical filters also find pre-migration notifications.
function notificationOriginAliases(value) {
    const canonical = normalizeProduct(value);
    const aliases = Object.keys(PRODUCT_ALIASES).filter(key => PRODUCT_ALIASES[key] === canonical);
    return [...new Set([canonical, ...aliases, ...aliases.map(key => key.toUpperCase())])];
}

module.exports = { NOTIFICATION_PRODUCTS, normalizeProduct, normalizeEventKey, normalizeNotification, notificationOriginAliases };
