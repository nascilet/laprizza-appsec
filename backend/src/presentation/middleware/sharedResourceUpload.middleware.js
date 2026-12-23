'use strict';

const multer = require('multer');
const path = require('node:path');
const yauzl = require('yauzl');

const ValidationError = require(
    '../../application/errors/ValidationError'
);

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const ALLOWED_FILES = {
    '.pdf': {
        mimeType: 'application/pdf'
    },
    '.png': {
        mimeType: 'image/png'
    },
    '.jpg': {
        mimeType: 'image/jpeg'
    },
    '.jpeg': {
        mimeType: 'image/jpeg'
    },
    '.docx': {
        mimeType: 'application/zip',
        requiredEntries: [
            '[Content_Types].xml',
            'word/document.xml'
        ],
        expectedContentType:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
    },
    '.xlsx': {
        mimeType: 'application/zip',
        requiredEntries: [
            '[Content_Types].xml',
            'xl/workbook.xml'
        ],
        expectedContentType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'
    }
};

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_FILE_SIZE,
        files: 1
    }
});

function validateOfficeArchive(buffer, configuration) {
    return new Promise((resolve, reject) => {
        yauzl.fromBuffer(
            buffer,
            { lazyEntries: true },
            (error, zipFile) => {
                if (error) {
                    return reject(
                        new ValidationError('Invalid Office document.')
                    );
                }

                const entries = new Set();
                let entryCount = 0;
                let totalUncompressedSize = 0;
                let contentTypes = null;

                zipFile.on('error', () => {
                    reject(
                        new ValidationError('Invalid Office document.')
                    );
                });

                zipFile.on('end', () => {
                    const hasRequiredEntries =
                        configuration.requiredEntries.every(
                            entry => entries.has(entry)
                        );

                    const hasCorrectContentType =
                        contentTypes &&
                        contentTypes.includes(
                            configuration.expectedContentType
                        );

                    if (!hasRequiredEntries || !hasCorrectContentType) {
                        return reject(
                            new ValidationError(
                                'The file is not a valid document of the declared type.'
                            )
                        );
                    }

                    resolve();
                });

                zipFile.on('entry', entry => {
                    entryCount++;
                    totalUncompressedSize += entry.uncompressedSize;

                    if (
                        entryCount > 1000 ||
                        totalUncompressedSize > 100 * 1024 * 1024 ||
                        (entry.generalPurposeBitFlag & 0x1) !== 0
                    ) {
                        zipFile.close();

                        return reject(
                            new ValidationError(
                                'The Office document exceeds the allowed internal limits or is encrypted.'
                            )
                        );
                    }

                    entries.add(entry.fileName);

                    if (entry.fileName !== '[Content_Types].xml') {
                        zipFile.readEntry();
                        return;
                    }

                    zipFile.openReadStream(entry, (streamError, stream) => {
                        if (streamError) {
                            zipFile.close();

                            return reject(
                                new ValidationError(
                                    'Invalid Office document structure.'
                                )
                            );
                        }

                        const chunks = [];
                        let size = 0;
                        const maxContentTypesSize = 1024 * 1024;

                        stream.on('data', chunk => {
                            size += chunk.length;

                            if (size > maxContentTypesSize) {
                                stream.destroy(
                                    new Error('Content types file too large.')
                                );
                                return;
                            }

                            chunks.push(chunk);
                        });

                        stream.on('error', () => {
                            zipFile.close();

                            reject(
                                new ValidationError(
                                    'Invalid Office document structure.'
                                )
                            );
                        });

                        stream.on('end', () => {
                            contentTypes = Buffer
                                .concat(chunks)
                                .toString('utf8');

                            zipFile.readEntry();
                        });
                    });
                });

                zipFile.readEntry();
            }
        );
    });
}

async function validateFileContent(file) {
    if (!file || !Buffer.isBuffer(file.buffer)) {
        throw new ValidationError('A file must be provided.');
    }

    const extension = path.extname(file.originalname).toLowerCase();
    const configuration = ALLOWED_FILES[extension];

    if (!configuration) {
        throw new ValidationError('Unsupported file extension.');
    }

    const { fileTypeFromBuffer } = await import('file-type');

    const detectedType = await fileTypeFromBuffer(file.buffer);

    if (
        !detectedType ||
        detectedType.mime !== configuration.mimeType
    ) {
        throw new ValidationError(
            'The file content does not match its extension.'
        );
    }

    if (configuration.requiredEntries) {
        await validateOfficeArchive(file.buffer, configuration);
    }

    file.extension = extension;

    file.detectedMimeType =
        extension === '.docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : extension === '.xlsx'
                ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                : configuration.mimeType;
}

function sharedResourceUpload(req, res, next) {
    upload.single('file')(req, res, async error => {
        if (error) {
            if (error instanceof multer.MulterError) {
                if (error.code === 'LIMIT_FILE_SIZE') {
                    return next(
                        new ValidationError(
                            'The maximum file size is 10 MB.'
                        )
                    );
                }

                return next(
                    new ValidationError(
                        'The uploaded file could not be processed.'
                    )
                );
            }

            return next(error);
        }

        try {
            await validateFileContent(req.file);
            return next();
        } catch (validationError) {
            return next(validationError);
        }
    });
}

module.exports = sharedResourceUpload;
