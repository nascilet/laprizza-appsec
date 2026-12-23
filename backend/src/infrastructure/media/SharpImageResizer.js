'use strict';

const sharp = require('sharp');

const ImageResizer = require('../../application/interfaces/ImageResizer');

// Thumbnails with sharp (libvips): WebP, never enlarged, transparency kept.
class SharpImageResizer extends ImageResizer {
    async thumbnail(data, { width }) {
        const output = await sharp(data, { failOn: 'error' })
            .rotate()
            .resize({ width, withoutEnlargement: true })
            .webp({ quality: 78, effort: 4 })
            .toBuffer();

        return { contentType: 'image/webp', data: output };
    }
}

module.exports = SharpImageResizer;
