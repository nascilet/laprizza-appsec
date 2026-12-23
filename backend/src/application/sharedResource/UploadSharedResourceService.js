'use strict';
const { randomUUID } = require('node:crypto');

const ValidationError = require('../errors/ValidationError');

const ALLOWED_CATEGORIES = [
    'operational-documents',
    'project-reports',
    'manuals'
];

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const EXPECTED_MIME_TYPES = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};

class UploadSharedResourceService {
    constructor(
        sharedResourceRepository,
        sharedResourceAuditRepository,
        sharedResourceFileRepository
    ) {
        this.sharedResourceRepository =
            sharedResourceRepository;

        this.sharedResourceAuditRepository =
            sharedResourceAuditRepository;

        this.sharedResourceFileRepository =
            sharedResourceFileRepository;
    }

    async execute(resource, actorId) {
        if (!actorId) {
            throw new ValidationError(
                'The uploading user is required.'
            );
        }

        if (!resource || !resource.file) {
            throw new ValidationError(
                'A file is required.'
            );
        }

        const { file, category } = resource;

        if (
            !Buffer.isBuffer(file.buffer) ||
            file.buffer.length === 0 ||
            !file.extension ||
            !file.detectedMimeType
        ) {
            throw new ValidationError(
                'Invalid file information.'
            );
        }

        if (
            file.size !== file.buffer.length ||
            file.size > MAX_FILE_SIZE
        ) {
            throw new ValidationError(
                'Invalid file size. The maximum size is 10 MB.'
            );
        }

        if (!ALLOWED_CATEGORIES.includes(category)) {
            throw new ValidationError(
                'Invalid shared resource category.'
            );
        }

        const extension = file.extension.toLowerCase();

        const expectedMimeType =
            EXPECTED_MIME_TYPES[extension];

        if (
            !expectedMimeType ||
            expectedMimeType !== file.detectedMimeType
        ) {
            throw new ValidationError(
                'File extension does not match its content.'
            );
        }

        const originalName = file.originalname;

        if (
            typeof originalName !== 'string' ||
            !originalName.trim()
        ) {
            throw new ValidationError(
                'Invalid original file name.'
            );
        }

        const resourceId = randomUUID();

        let storedName = null;
        let savedResource = null;

        try {
            storedName =
                await this.sharedResourceFileRepository.save(
                    {
                        buffer: file.buffer,
                        extension
                    },
                    category
                );

            savedResource =
                await this.sharedResourceRepository.create({
                    resourceId,
                    originalName: originalName.trim(),
                    storedName,
                    category,
                    mimeType: file.detectedMimeType,
                    size: file.size,
                    uploadedBy: actorId
                });

            await this.sharedResourceAuditRepository.create({
                actorId,
                action: 'upload',
                resourceId,
                fileName: originalName.trim(),
                outcome: 'success'
            });

            return savedResource;
        } catch (error) {
            // Compensation: there is no transaction across the database and the file system.
            if (storedName) {
                try {
                    await this.sharedResourceRepository.delete(
                        resourceId
                    );
                } catch (rollbackError) {
                    // Keep the original error.
                }
            }

            if (storedName) {
                try {
                    await this.sharedResourceFileRepository.delete(
                        storedName,
                        category
                    );
                } catch (rollbackError) {
                    // Keep the original error.
                }
            }

            try {
                await this.sharedResourceAuditRepository.create({
                    actorId,
                    action: 'upload',
                    resourceId,
                    fileName: originalName.trim(),
                    outcome: 'failure',
                    details: 'Failed to upload shared resource.'
                });
            } catch (auditError) {
                // Keep the original error.
            }

            throw error;
        }
    }
}

module.exports = UploadSharedResourceService;
