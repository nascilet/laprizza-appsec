'use strict';

// The 14 allergens that must be declared in the EU
// (Regulation (EU) No 1169/2011, Annex II).
//
// Each one has a stable code: the front end translates the code, so these
// allergens always show in the visitor's language, whatever name the Manager
// typed. The names below (English and Portuguese, singular and plural) are
// the ones recognised; they are compared without letter case or accents.
const EU_ALLERGENS = Object.freeze({
    gluten: ['gluten', 'cereals containing gluten', 'cereais que contem gluten', 'trigo', 'wheat'],
    crustaceans: ['crustaceans', 'crustacean', 'crustaceos', 'crustaceo', 'shellfish', 'marisco', 'mariscos'],
    eggs: ['eggs', 'egg', 'ovos', 'ovo'],
    fish: ['fish', 'peixe', 'peixes'],
    peanuts: ['peanuts', 'peanut', 'amendoins', 'amendoim'],
    soy: ['soy', 'soya', 'soybeans', 'soybean', 'soja'],
    milk: [
        'milk', 'lactose', 'dairy', 'milk and dairy products',
        'leite', 'leite e derivados', 'laticinios', 'lacticinios'
    ],
    treeNuts: ['tree nuts', 'tree nut', 'nuts', 'frutos de casca rija', 'frutos secos', 'nozes'],
    celery: ['celery', 'aipo'],
    mustard: ['mustard', 'mostarda'],
    sesame: ['sesame', 'sesame seeds', 'sesamo', 'sementes de sesamo'],
    sulphites: [
        'sulphites', 'sulphite', 'sulfites', 'sulfite',
        'sulphur dioxide and sulphites', 'sulfitos', 'sulfito',
        'dioxido de enxofre e sulfitos'
    ],
    lupin: ['lupin', 'lupine', 'tremoco', 'tremocos', 'tremoco (lupino)', 'lupino'],
    molluscs: ['molluscs', 'mollusc', 'mollusks', 'mollusk', 'moluscos', 'molusco']
});

const CODE_BY_NAME = new Map(
    Object.entries(EU_ALLERGENS).flatMap(([code, names]) =>
        names.map(name => [name, code])
    )
);

function normalize(name) {
    return String(name)
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

// Code of the EU allergen with this name, or null for any other allergen.
function euAllergenCode(name) {
    return CODE_BY_NAME.get(normalize(name)) ?? null;
}

module.exports = {
    EU_ALLERGEN_CODES: Object.freeze(Object.keys(EU_ALLERGENS)),
    euAllergenCode
};
