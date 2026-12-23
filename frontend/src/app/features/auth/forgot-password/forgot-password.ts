import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';

import { PasswordRecoveryService } from '../../../core/auth/password-recovery.service';
import { LanguagePreferenceService } from '../../../core/i18n/language-preference.service';

// AA01: pedido do link de recuperação de password.
@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.scss'
})
export class ForgotPassword {
  readonly i18n = inject(LanguagePreferenceService);

  private readonly fb = inject(FormBuilder);
  private readonly recovery = inject(PasswordRecoveryService);

  readonly submitting = signal(false);
  readonly sent = signal(false);
  readonly error = signal<'invalid' | 'failed' | ''>('');

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]]
  });

  readonly labels = {
    pt: {
      title: 'Recuperar a password',
      subtitle:
        'Indica o email da tua conta. Vamos enviar-te um link para definires uma nova password.',
      email: 'Email',
      emailPlaceholder: 'exemplo@email.com',
      submit: 'Enviar link',
      submitting: 'A enviar...',
      // A mesma mensagem para qualquer email: não revela se a conta existe.
      sent:
        'Se existir uma conta ativa com este email, vais receber um link para definir uma nova password. O link é válido durante 30 minutos e só pode ser usado uma vez.',
      invalid: 'Introduz um email válido.',
      failed: 'Não foi possível enviar o pedido. Tenta novamente mais tarde.',
      back: 'Voltar ao início de sessão'
    },
    en: {
      title: 'Recover your password',
      subtitle:
        'Enter the email of your account. We will send you a link to set a new password.',
      email: 'Email',
      emailPlaceholder: 'example@email.com',
      submit: 'Send link',
      submitting: 'Sending...',
      sent:
        'If an active account exists with this email, you will receive a link to set a new password. The link is valid for 30 minutes and can be used only once.',
      invalid: 'Enter a valid email address.',
      failed: 'The request could not be sent. Please try again later.',
      back: 'Back to sign in'
    }
  };

  get text() {
    return this.labels[this.i18n.language()];
  }

  get errorMessage(): string {
    const code = this.error();
    return code ? this.text[code] : '';
  }

  submit(): void {
    this.error.set('');

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('invalid');
      return;
    }

    if (this.submitting()) {
      return;
    }

    this.submitting.set(true);

    this.recovery.requestLink(this.form.getRawValue().email).subscribe({
      next: () => {
        this.submitting.set(false);
        this.sent.set(true);
      },
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);
        this.error.set(error.status === 400 ? 'invalid' : 'failed');
      }
    });
  }
}
