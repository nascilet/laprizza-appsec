const nodemailer = require('nodemailer');

class PasswordResetEmailService {
    constructor() {
        const {
            SMTP_HOST,
            SMTP_PORT,
            SMTP_SECURE,
            SMTP_USER,
            SMTP_PASS,
            EMAIL_FROM
        } = process.env;

        if (
            !SMTP_HOST ||
            !SMTP_PORT ||
            !SMTP_USER ||
            !SMTP_PASS ||
            !EMAIL_FROM
        ) {
            throw new Error(
                'A configuração SMTP está incompleta. ' +
                'Verifica as variáveis de ambiente.'
            );
        }

        this.from = EMAIL_FROM;

        this.transporter = nodemailer.createTransport({
            host: SMTP_HOST,
            port: Number(SMTP_PORT),
            secure: SMTP_SECURE === 'true',
            auth: {
                user: SMTP_USER,
                pass: SMTP_PASS
            }
        });
    }

    escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    async sendPasswordResetLink({ email, name, resetUrl, expiresAt }) {
        if (!email || !resetUrl || !expiresAt) {
            throw new Error(
                'Email, link de recuperação e validade são obrigatórios.'
            );
        }

        const displayName = name || 'Utilizador';
        const safeName = this.escapeHtml(displayName);
        const safeUrl = this.escapeHtml(resetUrl);

        const formattedExpiry = new Date(expiresAt)
            .toLocaleString('pt-PT', {
                dateStyle: 'long',
                timeStyle: 'short',
                timeZone: 'Europe/Lisbon'
            });

        // O email nunca contém a password, só o link de uso único.
        const text = `
Olá ${displayName},

Recebemos um pedido para definir uma nova password na tua conta LaPrizza.

Para escolheres uma nova password, acede ao seguinte link:

${resetUrl}

Este link só pode ser usado uma vez e é válido até ${formattedExpiry}.

Se não pediste esta alteração, ignora este email: a tua password atual continua válida.

A equipa LaPrizza
        `.trim();

        const html = `
            <!DOCTYPE html>
            <html lang="pt">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport"
                          content="width=device-width, initial-scale=1.0">
                    <title>Recuperação da password LaPrizza</title>
                </head>
                <body style="margin: 0; padding: 24px; font-family: Arial, sans-serif; color: #333333; background-color: #f5f5f5;">
                    <div style="max-width: 560px; margin: 0 auto; padding: 32px; background-color: #ffffff; border-radius: 8px;">
                        <h1 style="color: #b33a2b;">LaPrizza</h1>

                        <h2>Recuperação da password</h2>

                        <p>Olá ${safeName},</p>

                        <p>
                            Recebemos um pedido para definir uma nova
                            password na tua conta LaPrizza.
                        </p>

                        <p style="margin: 32px 0;">
                            <a href="${safeUrl}"
                               style="display: inline-block; padding: 14px 24px; color: #ffffff; background-color: #b33a2b; text-decoration: none; border-radius: 5px; font-weight: bold;">
                                Definir nova password
                            </a>
                        </p>

                        <p>
                            Este link só pode ser usado uma vez e é válido até
                            <strong>${formattedExpiry}</strong>.
                        </p>

                        <p style="font-size: 13px; color: #777777;">
                            Se não pediste esta alteração, ignora este email:
                            a tua password atual continua válida.
                        </p>

                        <hr style="border: 0; border-top: 1px solid #eeeeee; margin: 24px 0;">

                        <p style="font-size: 12px; color: #999999;">
                            A equipa LaPrizza
                        </p>
                    </div>
                </body>
            </html>
        `;

        const result = await this.transporter.sendMail({
            from: this.from,
            to: email,
            subject: 'Recuperação da password LaPrizza',
            text,
            html
        });

        return {
            messageId: result.messageId,
            accepted: result.accepted,
            rejected: result.rejected
        };
    }
}

module.exports = PasswordResetEmailService;
