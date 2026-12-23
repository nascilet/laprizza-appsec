'use strict';

const multer = require('multer');

const ValidationError = require('../../application/errors/ValidationError');

const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

// Recognised from the file content, not from its name or declared type.
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_IMAGE_SIZE,
        files: 1
    }
});

// Reads one image from the multipart field "image" into req.file.
function productImageUpload(req, res, next) {
    upload.single('image')(req, res, async error => {
        if (error) {
            if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
                return next(new ValidationError('The maximum image size is 2 MB.'));
            }

            return next(
                error instanceof multer.MulterError
                    ? new ValidationError('The uploaded image could not be processed.')
                    : error
            );
        }

        try {
            if (!req.file || !Buffer.isBuffer(req.file.buffer)) {
                throw new ValidationError('An image must be provided.');
            }

            const { fileTypeFromBuffer } = await import('file-type');
            const detectedType = await fileTypeFromBuffer(req.file.buffer);

            if (!detectedType || !ALLOWED_IMAGE_TYPES.includes(detectedType.mime)) {
                throw new ValidationError('The image must be a PNG, JPEG or WebP file.');
            }

            req.file.detectedMimeType = detectedType.mime;

            return next();
        } catch (validationError) {
            return next(validationError);
        }
    });
}

module.exports = productImageUpload;
