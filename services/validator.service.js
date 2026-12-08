

function globalValidator(context = {}) {
    const requiredKeys = ["name"];

    let givenKeys = Object.keys(context);

    for (let key of requiredKeys) {
        if (!givenKeys.includes(key)) {
            return false;
        }
    }

    return true;
}


const validators = {
    ASM_WEEKLY_EXPOSURE_SUMMARY: (context = {}) => {
        const severities = ['critical', 'high', 'medium', 'low'];
        return severities.every((key) => Number.isInteger(context[key]) && context[key] >= 0)
            && context.total === severities.reduce((total, key) => total + context[key], 0)
            && typeof context.dashboardUrl === 'string' && /^https?:\/\//.test(context.dashboardUrl)
            && typeof context.subject === 'string' && typeof context.reportDate === 'string';
    },
    "global": globalValidator
}


const getValidatorForTemplate = (slug) => {
    let validator = validators[slug];

    return validator || (() => true);
}

module.exports = { getValidatorForTemplate };
