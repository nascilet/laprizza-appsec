import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Location } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';

import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordPolicy,
  passwordsMatch
} from '../../../core/auth/password-policy';
import { PasswordRecoveryService } from '../../../core/auth/password-recovery.service';
import { LanguagePreferenceService } from '../../../core/i18n/language-preference.service';

type ResetError =
  | 'form'
  | 'invalidLink'
  | 'sameAsEmail'
  | 'rejected'
  | 'failed'
  | '';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.html',
  styleUrl: './reset-password.scss'
})
export class ResetPassword implements OnInit {
  readonly i18n = inject(LanguagePreferenceService);

  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly recovery = inject(PasswordRecoveryService);

  private token = '';

  readonly submitting = signal(false);
  readonly done = signal(false);
  readonly error = signal<ResetError>('');
  readonly serverMessage = signal('');

  readonly form = this.fb.nonNullable.group(
    {
      newPassword: ['', [Validators.required, passwordPolicy]],
      confirmation: ['', Validators.required]
    },
    { validators: passwordsMatch('newPassword', 'confirmation') }
  );

  readonly labels = {
    pt: {
      title: 'Nova password',
      subtitle: 'Escolhe a nova password da tua conta LaPrizza.',
      rules: `Entre ${PASSWORD_MIN_LENGTH} e ${PASSWORD_MAX_LENGTH} caracteres. Não uses o teu email. Uma frase com várias palavras é uma boa escolha.`,
      newPassword: 'Nova password',
      confirmation: 'Confirmar a nova password',
      submit: 'Guardar a nova password',
      submitting: 'A guardar...',
      tooShort: `A password tem de ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
      tooLong: `A password não pode ter mais de ${PASSWORD_MAX_LENGTH} caracteres.`,
      blank: 'A password não pode ser composta apenas por espaços.',
      mismatch: 'As duas passwords não são iguais.',
      form: 'Corrige os campos assinalados.',
      sameAsEmail: 'A password não pode ser igual ao email.',
      invalidLink: 'O link de recuperação é inválido, já foi usado ou expirou. Pede um novo link.',
      failed: 'Não foi possível guardar a password. Tenta novamente mais tarde.',
      done: 'A password foi alterada. Já podes iniciar sessão com a nova password.',
      newLink: 'Pedir um novo link',
      login: 'Iniciar sessão'
    },
    en: {
      title: 'New password',
      subtitle: 'Choose the new password for your LaPrizza account.',
      rules: `Between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters. Do not use your email. A phrase with several words is a good choice.`,
      newPassword: 'New password',
      confirmation: 'Confirm the new password',
      submit: 'Save the new password',
      submitting: 'Saving...',
      tooShort: `The password must have at least ${PASSWORD_MIN_LENGTH} characters.`,
      tooLong: `The password cannot have more than ${PASSWORD_MAX_LENGTH} characters.`,
      blank: 'The password cannot contain only spaces.',
      mismatch: 'The two passwords do not match.',
      form: 'Correct the highlighted fields.',
      sameAsEmail: 'The password cannot be the same as your email.',
      invalidLink: 'The recovery link is invalid, has already been used or has expired. Ask for a new link.',
      failed: 'The password could not be saved. Please try again later.',
      done: 'Your password has been changed. You can now sign in with the new password.',
      newLink: 'Ask for a new link',
      login: 'Sign in'
    }
  };

  get text() {
    return this.labels[this.i18n.language()];
  }

  get passwordError(): string {
    const control = this.form.controls.newPassword;

    if (!control.touched) {
      return '';
    }

    if (control.hasError('passwordTooShort')) return this.text.tooShort;
    if (control.hasError('passwordTooLong')) return this.text.tooLong;
    if (control.hasError('passwordBlank')) return this.text.blank;
    return '';
  }

  get confirmationError(): string {
    return this.form.controls.confirmation.touched &&
    this.form.hasError('passwordsMismatch')
      ? this.text.mismatch
      : '';
  }

  get errorMessage(): string {
    const code = this.error();

    if (code === 'rejected') {
      return this.serverMessage();
    }

    return code ? this.text[code] : '';
  }

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';

    if (!/^[a-fA-F0-9]{64}$/.test(this.token)) {
      this.error.set('invalidLink');
      return;
    }

    this.location.replaceState('/reset-password');
  }

  submit(): void {
    if (this.error() !== 'invalidLink') {
      this.error.set('');
    }

    if (this.form.invalid || this.error() === 'invalidLink') {
      this.form.markAllAsTouched();
      if (!this.error()) {
        this.error.set('form');
      }
      return;
    }

    if (this.submitting()) {
      return;
    }

    this.submitting.set(true);

    const { newPassword } = this.form.getRawValue();

    this.recovery.resetPassword(this.token, newPassword).subscribe({
      next: () => {
        this.submitting.set(false);
        this.done.set(true);
        this.form.reset();
      },
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);
        this.handleError(error);
      }
    });
  }

  private handleError(error: HttpErrorResponse): void {
    const message: string = error.error?.message ?? '';

    if (error.status === 400 && /link de recuperação/i.test(message)) {
      this.error.set('invalidLink');
      return;
    }

    if (error.status === 400 && /igual ao email/i.test(message)) {
      this.error.set('sameAsEmail');
      return;
    }

    if (error.status === 400 && message && !error.error?.details) {
      this.serverMessage.set(message);
      this.error.set('rejected');
      return;
    }

    this.error.set(error.status === 400 ? 'invalidLink' : 'failed');
  }
}
