const { isSlug, slugFromName, SLUG_MAX_LENGTH } = require('../../domain/shared/identity');

async function kitchenConfigurationCode(repository, content, name) {
    const fromContent = typeof content?.id === 'string' ? content.id.trim().toLowerCase() : '';
    const base = isSlug(fromContent) ? fromContent : slugFromName(name);

    for (let attempt = 1; ; attempt++) {
        const suffix = attempt === 1 ? '' : `-${attempt}`;
        // Reserve room for the suffix within the slug length limit.
        const code = base.slice(0, SLUG_MAX_LENGTH - suffix.length).replace(/-+$/, '') + suffix;

        if (!(await repository.findById(code))) {
            return code;
        }
    }
}

module.exports = kitchenConfigurationCode;
