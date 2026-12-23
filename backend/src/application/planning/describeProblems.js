// AI01 / AI02: the planning service identifies items by their identifiers
// (a pizza for a size is '<pizzaId>_<pizzaSizeCode>', a sold item '<id>:sale').
// The Manager reads names, so the messages use the product names; the
// itemId of each problem is kept.
function describeProblems(problems, products) {
    if (!Array.isArray(problems)) {
        return problems;
    }

    // Longer identifiers first, so that none is replaced inside another one.
    const names = products
        .map(product => [product.id, product.name])
        .filter(([id, name]) => id && name)
        .sort(([a], [b]) => b.length - a.length);

    const described = text => names.reduce(
        (result, [id, name]) => result
            .replaceAll(`${id}:sale`, name)
            .replace(new RegExp(`${escapeRegExp(id)}_([A-Z][A-Z0-9_]*)`, 'g'), (_, size) => `${name} (${size})`)
            .replaceAll(id, name),
        text
    );

    return problems.map(problem =>
        typeof problem?.message === 'string'
            ? { ...problem, message: described(problem.message) }
            : problem
    );
}

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = describeProblems;
