'use strict';

// SEC-14 (CWE-1333): linear-time checks instead of regular expressions that backtrack
// on long input. /^[^\s@]+@[^\s@]+\.[^\s@]+$/ and /-+$/ are quadratic: 50,000 characters
// kept the event loop busy for seconds. The API caps these values first (Joi), so this
// keeps the domain safe for every other caller too.

// One "@", no spaces, and a domain of non-empty labels separated by dots. A label cannot
// contain a dot, so every character has a single way to match.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

function isEmailShape(value) {
    return typeof value === 'string' && EMAIL_SHAPE.test(value);
}

// Removes a repeated character from the start and/or the end of a string.
function trimCharacter(value, character, { start = true, end = true } = {}) {
    let from = 0;
    let to = value.length;

    if (start) {
        while (from < to && value[from] === character) from += 1;
    }
    if (end) {
        while (to > from && value[to - 1] === character) to -= 1;
    }

    return value.slice(from, to);
}

// The order of Array.prototype.sort() without a comparator (UTF-16 code units), written out.
function compareCodeUnits(a, b) {
    if (a < b) return -1;
    return a > b ? 1 : 0;
}

module.exports = { EMAIL_SHAPE, isEmailShape, trimCharacter, compareCodeUnits };
