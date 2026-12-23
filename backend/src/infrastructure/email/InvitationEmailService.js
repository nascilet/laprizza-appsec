const nodemailer = require('nodemailer');

class InvitationEmailService {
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

    async sendActivationInvitation({
        email,
        name,
        activationUrl,
        expiresAt
    }) {
        if (!email || !activationUrl || !expiresAt) {
            throw new Error(
                'Email, link de ativação e validade são obrigatórios.'
            );
        }

        const safeName = this.escapeHtml(name || 'Utilizador');
        const safeUrl = this.escapeHtml(activationUrl);

        const formattedExpiry = new Date(expiresAt)
            .toLocaleString('pt-PT', {
                dateStyle: 'long',
                timeStyle: 'short',
                timeZone: 'Europe/Lisbon'
            });

        const text = `
Olá ${name || 'Utilizador'},

Foi enviado um convite para ativar a tua conta LaPrizza.

Para ativares a tua conta, acede ao seguinte link:

${activationUrl}

Este link é válido até ${formattedExpiry}.

Se não estavas à espera deste convite, podes ignorar este email.

A equipa LaPrizza
        `.trim();

        const html = `
            <!DOCTYPE html>
            <html lang="pt">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport"
                          content="width=device-width, initial-scale=1.0">
                    <title>Ativação da conta LaPrizza</title>
                </head>
                <body style="
                    margin: 0;
                    padding: 24px;
                    font-family: Arial, sans-serif;
                    color: #333333;
                    background-color: #f5f5f5;
                ">
                    <div style="
                        max-width: 560px;
                        margin: 0 auto;
                        padding: 32px;
                        background-color: #ffffff;
                        border-radius: 8px;
                    ">
                        <h1 style="color: #b33a2b;">
                            LaPrizza
                        </h1>

                        <h2>Ativação da tua conta</h2>

                        <p>Olá ${safeName},</p>

                        <p>
                            Foi enviado um convite para ativares
                            a tua conta LaPrizza.
                        </p>

                        <p>
                            Para concluir a ativação, utiliza o
                            botão abaixo:
                        </p>

                        <p style="margin: 32px 0;">
                            <a
                                href="${safeUrl}"
                                style="
                                    display: inline-block;
                                    padding: 14px 24px;
                                    color: #ffffff;
                                    background-color: #b33a2b;
                                    text-decoration: none;
                                    border-radius: 5px;
                                    font-weight: bold;
                                "
                            >
                                Ativar conta
                            </a>
                        </p>

                        <p>
                            Este link é válido até
                            <strong>${formattedExpiry}</strong>.
                        </p>

                        <p style="
                            font-size: 13px;
                            color: #777777;
                        ">
                            Se não estavas à espera deste convite,
                            podes ignorar este email.
                        </p>

                        <hr style="
                            border: 0;
                            border-top: 1px solid #eeeeee;
                            margin: 24px 0;
                        ">

                        <p style="
                            font-size: 12px;
                            color: #999999;
                        ">
                            A equipa LaPrizza
                        </p>
                    </div>
                </body>
            </html>
        `;

        const result = await this.transporter.sendMail({
            from: this.from,
            to: email,
            subject: 'Ativação da conta LaPrizza',
            text,
            html
        });

        return {
            messageId: result.messageId,
            accepted: result.accepted,
            rejected: result.rejected
        };
    }
    async verifyConnection() {
        return this.transporter.verify();
    }
}

module.exports = InvitationEmailService;
