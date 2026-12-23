'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const ProductModel = require('../database/models/ProductModel');
const ProductImageModel = require('../database/models/ProductImageModel');

const BootstrapRunner = require('./BootstrapRunner');

// Pictures of the sellable products of the demonstration catalogue
// (bootstrapProducts). Runs after the products are seeded.
const BOOTSTRAP_ID = 'product-images-v1-demo-catalogue';

const ASSETS_DIRECTORY = path.join(__dirname, 'assets', 'product-images');

const CONTENT_TYPE = 'image/webp';

const COLLATION = {
    locale: 'en',
    strength: 2
};

// Product name -> file in ASSETS_DIRECTORY.
const productImages = {
    'Cola 33cl': 'cola-33cl.webp',
    'Cola Zero 33cl': 'cola-zero-33cl.webp',
    'Lemon Iced Tea 33cl': 'lemon-iced-tea-33cl.webp',
    'Still Water 50cl': 'still-water-50cl.webp',
    'Sparkling Water 50cl': 'sparkling-water-50cl.webp',
    'Red Wine 75cl': 'red-wine-75cl.webp',
    'Lager Beer 33cl': 'lager-beer-33cl.webp',

    'Garlic Bread': 'garlic-bread.webp',
    'Sesame Breadsticks': 'sesame-breadsticks.webp',
    'Mozzarella Sticks': 'mozzarella-sticks.webp',
    'Calamari Fritti': 'calamari-fritti.webp',
    'Chicken Wings': 'chicken-wings.webp',

    'Tiramisu': 'tiramisu.webp',
    'Panna Cotta': 'panna-cotta.webp',
    'Chocolate Lava Cake': 'chocolate-lava-cake.webp',
    'Pistachio Cannoli': 'pistachio-cannoli.webp',
    'Lemon Sorbet': 'lemon-sorbet.webp',

    'Margherita': 'margherita.webp',
    'Pepperoni Classica': 'pepperoni-classica.webp',
    'Diavola': 'diavola.webp',
    'Prosciutto e Funghi': 'prosciutto-e-funghi.webp',
    'Capricciosa': 'capricciosa.webp',
    'Hawaiian': 'hawaiian.webp',
    'Tonno e Cipolla': 'tonno-e-cipolla.webp',
    'Napoletana': 'napoletana.webp',
    'Quattro Formaggi': 'quattro-formaggi.webp',
    'Carbonara': 'carbonara.webp',
    'Vegetariana': 'vegetariana.webp',
    'Vegan Garden': 'vegan-garden.webp',
    'Parma': 'parma.webp',
    'Pesto Genovese': 'pesto-genovese.webp',
    'Gorgonzola e Noci': 'gorgonzola-e-noci.webp',
    'Frutti di Mare': 'frutti-di-mare.webp'
};

function warn(message) {
    console.warn(`[Bootstrap] ${BOOTSTRAP_ID}: ${message}`);
}

// Only sellable products have a picture. A product that is missing, no
// longer sellable or already has a picture (set by a Manager) is left alone.
async function seedImages(session) {
    for (const [name, file] of Object.entries(productImages)) {
        const product = await ProductModel
            .findOne({ name })
            .collation(COLLATION)
            .session(session)
            .lean();

        if (!product?.isSellable) {
            warn(`no image for "${name}" (product missing or not sellable).`);
            continue;
        }

        const productId = String(product._id);

        if (await ProductImageModel.exists({ productId }).session(session)) {
            continue;
        }

        const data = await fs.readFile(path.join(ASSETS_DIRECTORY, file));

        await ProductImageModel.create(
            [{ productId, contentType: CONTENT_TYPE, data }],
            { session }
        );
    }
}

async function bootstrapProductImages() {
    await ProductImageModel.init();

    await BootstrapRunner.run(BOOTSTRAP_ID, seedImages);
}

bootstrapProductImages.productImages = productImages;
bootstrapProductImages.ASSETS_DIRECTORY = ASSETS_DIRECTORY;

module.exports = bootstrapProductImages;
