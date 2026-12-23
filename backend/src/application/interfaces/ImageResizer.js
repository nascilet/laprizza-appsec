'use strict';

// Port: produces smaller versions of pictures.
class ImageResizer {
    // Returns { contentType, data }: a picture at most `width` pixels wide,
    // keeping its proportions and transparency. Rejects when `data` is not a
    // readable image.
    async thumbnail(data, { width }) {
        throw new Error('Not implemented.');
    }
}

module.exports = ImageResizer;
