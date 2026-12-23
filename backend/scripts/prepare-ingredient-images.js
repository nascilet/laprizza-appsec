'use strict';

// WEB08: prepares the ingredient photos of the pizza studio.
//
//   node scripts/prepare-ingredient-images.js <folder with the PNGs>
//
// Takes the generated PNGs (named as in the list of ingredient images, e.g.
// dough-traditional.png, topping-pepperoni.png), trims the transparent
// border so every layer and piece fills its square exactly, and writes WebP
// files to frontend/public/images/ingredients: one for the pizza and a small
// one for the choice buttons. It also writes the list of available photos
// for the SPA. It lives in the back end because sharp is a dependency here.

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const OUTPUT = path.resolve(__dirname, '../../frontend/public/images/ingredients');
const MANIFEST = path.resolve(
    __dirname,
    '../../frontend/src/app/shared/pizza-visual/ingredient-photos.ts'
);

// Pixel size of each kind of file (square).
const SIZES = { layer: 768, piece: 192, icon: 112 };

const NAME = /^(dough|sauce|cheese|topping)-[a-z0-9-]+\.png$/;

// Fine flakes would vanish if their edge were trimmed.
const KEEP_EDGES = new Set(['topping-dried-oregano']);

// Square around the visible content, centred on its centre of mass (alpha
// weighted) rather than on its bounding box: a few loose cheese strands on one
// side must not push the layer off centre, or the layers would not line up.
async function squareAroundContent(file) {
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let total = 0;
    let sumX = 0;
    let sumY = 0;

    for (let y = 0; y < info.height; y += 1) {
        for (let x = 0; x < info.width; x += 1) {
            const alpha = data[(y * info.width + x) * 4 + 3];
            total += alpha;
            sumX += alpha * x;
            sumY += alpha * y;
        }
    }

    const cx = sumX / total;
    const cy = sumY / total;

    // Radius that keeps the solid content (alpha above half) inside the square.
    let radius = 0;

    for (let y = 0; y < info.height; y += 1) {
        for (let x = 0; x < info.width; x += 1) {
            if (data[(y * info.width + x) * 4 + 3] > 127) {
                radius = Math.max(radius, Math.abs(x - cx), Math.abs(y - cy));
            }
        }
    }

    const half = Math.ceil(radius) + 1;
    const left = Math.round(cx) - half;
    const top = Math.round(cy) - half;
    const side = half * 2;

    // Pad with transparency where the square goes past the picture.
    const pad = {
        left: Math.max(0, -left),
        top: Math.max(0, -top),
        right: Math.max(0, left + side - info.width),
        bottom: Math.max(0, top + side - info.height)
    };

    return sharp(file)
        .ensureAlpha()
        .extend({ ...pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .extract({ left: left + pad.left, top: top + pad.top, width: side, height: side });
}

// Removes the pale halo left around cut-out photos: the alpha channel shrinks
// by `pixels` (minimum of the neighbourhood), so the edge is the ingredient
// itself and not the old background.
async function defringe(buffer, pixels) {
    const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = new Uint8Array(info.width * info.height);

    for (let i = 0; i < alpha.length; i += 1) {
        alpha[i] = data[i * 4 + 3];
    }

    for (let y = 0; y < info.height; y += 1) {
        for (let x = 0; x < info.width; x += 1) {
            let min = 255;

            for (let dy = -pixels; dy <= pixels; dy += 1) {
                for (let dx = -pixels; dx <= pixels; dx += 1) {
                    const nx = x + dx;
                    const ny = y + dy;
                    const value = nx < 0 || ny < 0 || nx >= info.width || ny >= info.height ? 0 : alpha[ny * info.width + nx];
                    min = Math.min(min, value);
                }
            }

            data[(y * info.width + x) * 4 + 3] = min;
        }
    }

    return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

async function prepare(file, size, output, trimEdges = true) {
    const content = await (await squareAroundContent(file)).png().toBuffer();
    const { width } = await sharp(file).metadata();
    // About 3 pixels on a 1024-pixel picture.
    const square = trimEdges ? await defringe(content, Math.max(1, Math.round(width / 340))) : content;

    await sharp(square)
        .resize(size, size)
        .webp({ quality: 82, alphaQuality: 90, effort: 6 })
        .toFile(output);
}

async function main() {
    const source = process.argv[2];

    if (!source || !fs.existsSync(source)) {
        console.error('Usage: node scripts/prepare-ingredient-images.js <folder with the PNGs>');
        process.exit(1);
    }

    fs.mkdirSync(OUTPUT, { recursive: true });

    for (const name of fs.readdirSync(source).filter(file => NAME.test(file)).sort()) {
        const key = name.replace(/\.png$/, '');
        const kind = key.startsWith('topping-') ? 'piece' : 'layer';
        const input = path.join(source, name);

        const trimEdges = !KEEP_EDGES.has(key);

        await prepare(input, SIZES[kind], path.join(OUTPUT, `${key}.webp`), trimEdges);
        await prepare(input, SIZES.icon, path.join(OUTPUT, `${key}-icon.webp`), trimEdges);
        console.log(`${key}: ${kind}`);
    }

    // The list comes from the output folder, so photos prepared earlier stay listed.
    const keys = fs.readdirSync(OUTPUT)
        .filter(file => file.endsWith('.webp') && !file.endsWith('-icon.webp'))
        .map(file => file.replace(/\.webp$/, ''))
        .sort();

    fs.writeFileSync(MANIFEST, [
        '// Generated by backend/scripts/prepare-ingredient-images.js: do not edit.',
        '// Ingredient photos available in /images/ingredients (WEB08).',
        'export const INGREDIENT_PHOTOS: ReadonlySet<string> = new Set([',
        ...keys.map(key => `  '${key}',`),
        ']);',
        ''
    ].join('\n'));

    console.log(`${keys.length} photos listed in ${path.relative(process.cwd(), MANIFEST)}`);
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
