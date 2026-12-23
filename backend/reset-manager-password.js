require('dotenv').config();

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const UserModel = require('./src/infrastructure/database/models/UserModel');

async function main() {
    const email = 'teste@example.com';
    const password = process.env.MANAGER_TEST_PASSWORD;

    if (!password || password.length < 8) {
        throw new Error(
            'Define uma password de teste com pelo menos 8 caracteres.'
        );
    }

    await mongoose.connect(process.env.MONGODB_URI);

    const user = await UserModel.findOne({ email });

    if (!user) {
        throw new Error('O utilizador Manager não foi encontrado.');
    }

    user.passwordHash = await bcrypt.hash(password, 12);
    await user.save();

    console.log('Password do Manager atualizada com sucesso.');
    console.log('A role do utilizador foi mantida:', user.roles);

    await mongoose.disconnect();
}

main().catch(async error => {
    console.error('Erro:', error.message);
    await mongoose.disconnect().catch(() => {});
    process.exitCode = 1;
});