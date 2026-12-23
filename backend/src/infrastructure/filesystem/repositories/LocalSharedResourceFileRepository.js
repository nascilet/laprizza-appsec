'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const NotFoundError = require(
    '../../../application/errors/NotFoundError'
);

const ALLOWED_CATEGORIES = [
    'operational-documents',
    'project-reports',
    'manuals'
];

const ALLOWED_EXTENSIONS = [
    '.pdf',
    '.png',
    '.jpg',
    '.jpeg',
    '.docx',
    '.xlsx'
];

class LocalSharedResourceFileRepository {
    constructor(
        rootPath = process.env.SHARED_RESOURCES_ROOT || '/app/shared'
    ) {
        this.rootPath = path.resolve(rootPath);
    }

    validateCategory(category) {
        if (!ALLOWED_CATEGORIES.includes(category)) {
            throw new Error('Invalid shared resource category.');
        }
    }

    validateStoredName(storedName) {
        const validName =
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|png|jpg|jpeg|docx|xlsx)$/i;

        if (
            typeof storedName !== 'string' ||
            !validName.test(storedName)
        ) {
            throw new Error('Invalid stored file name.');
        }
    }

    async getCategoryDirectory(category) {
        this.validateCategory(category);

        await fs.mkdir(this.rootPath, {
            recursive: true,
            mode: 0o770
        });

        const rootDirectory = await fs.realpath(this.rootPath);

        const categoryPath = path.join(
            rootDirectory,
            category
        );

        await fs.mkdir(categoryPath, {
            recursive: true,
            mode: 0o770
        });

        const realCategoryPath = await fs.realpath(categoryPath);

        const relativePath = path.relative(
            rootDirectory,
            realCategoryPath
        );

        if (
            relativePath.startsWith('..') ||
            path.isAbsolute(relativePath)
        ) {
            throw new Error('Invalid shared resource directory.');
        }

        return realCategoryPath;
    }

    async getFilePath(storedName, category) {
        this.validateStoredName(storedName);

        const categoryDirectory =
            await this.getCategoryDirectory(category);

        return path.join(categoryDirectory, storedName);
    }

    async save(file, category) {
        if (
            !file ||
            !Buffer.isBuffer(file.buffer) ||
            file.buffer.length === 0
        ) {
            throw new Error('Invalid file content.');
        }

        const extension = file.extension?.toLowerCase();

        if (!ALLOWED_EXTENSIONS.includes(extension)) {
            throw new Error('Unsupported file extension.');
        }

        const categoryDirectory =
            await this.getCategoryDirectory(category);

        const storedName = `${randomUUID()}${extension}`;

        const filePath = path.join(
            categoryDirectory,
            storedName
        );

        await fs.writeFile(filePath, file.buffer, {
            flag: 'wx',
            mode: 0o640
        });

        return storedName;
    }

    async findByStoredName(storedName, category) {
        const filePath = await this.getFilePath(
            storedName,
            category
        );

        try {
            const fileInfo = await fs.lstat(filePath);

            if (!fileInfo.isFile()) {
                throw new NotFoundError(
                    'Shared resource file not found.'
                );
            }

            return filePath;
        } catch (error) {
            if (error.code === 'ENOENT') {
                throw new NotFoundError(
                    'Shared resource file not found.'
                );
            }

            throw error;
        }
    }

    async delete(storedName, category) {
        const filePath = await this.getFilePath(
            storedName,
            category
        );

        try {
            const fileInfo = await fs.lstat(filePath);

            if (!fileInfo.isFile()) {
                throw new NotFoundError(
                    'Shared resource file not found.'
                );
            }

            await fs.unlink(filePath);
        } catch (error) {
            if (error.code === 'ENOENT') {
                throw new NotFoundError(
                    'Shared resource file not found.'
                );
            }

            throw error;
        }
    }
}

module.exports = LocalSharedResourceFileRepository;
