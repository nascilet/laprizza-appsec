const mongoose = require('mongoose');

async function connectDatabase() {
    const uri = process.env.MONGODB_URI;

    if (!uri) {
        throw new Error(
            'MONGODB_URI não está definida no ficheiro .env'
        );
    }

    await mongoose.connect(uri);

    console.log('Ligação ao MongoDB estabelecida com sucesso.');
}

module.exports = connectDatabase;
