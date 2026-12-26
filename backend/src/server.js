require('dotenv').config();

const connectDatabase = require('./infrastructure/database/database');
const bootstrap = require('./infrastructure/bootstrap/bootstrap');
const { buildContainer } = require('./main/container');
const createApp = require('./main/app');
const { masterSecret } = require('./presentation/security/crypto/secretKeys');

const PORT = process.env.PORT || 3000;

async function startServer() {
    try {
        // SEC-03: fail at start-up, not on the first login, when the session
        // secret is missing or (in production) weak.
        masterSecret();

        const app = createApp(buildContainer());

        await connectDatabase();

        await bootstrap();

        app.listen(PORT, () => {
            console.log(
                `LaPrizza Backend running at http://localhost:${PORT}`
            );
        });
    } catch (error) {
        console.error(
            'Erro ao iniciar o backend:',
            error.message
        );

        process.exit(1);
    }
}

// startServer handles its own errors and exits on failure
void startServer();
