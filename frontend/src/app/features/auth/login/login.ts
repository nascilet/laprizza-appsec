
import {
  Component,
  inject,
  signal
} from '@angular/core';

import { CommonModule } from '@angular/common';

import {
  FormBuilder,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';

import {
  ActivatedRoute,
  Router,
  RouterLink
} from '@angular/router';

import { HttpErrorResponse } from '@angular/common/http';

import { AuthService } from '../../../core/auth/auth.service';

import {
  getLoginDestination,
  getManagementRoles
} from '../../../core/auth/role-access';

import { LanguagePreferenceService } from '../../../core/i18n/language-preference.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss'
})
export class Login {
  readonly auth = inject(AuthService);
  readonly i18n = inject(LanguagePreferenceService);

  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly submitting = signal(false);

  readonly error = signal<
    'invalid' | 'failed' | 'sessionFailed' | 'unavailable' | 'locked' | ''
  >('');

  readonly form = this.fb.nonNullable.group({
    email: [
      '',
      [Validators.required, Validators.email]
    ],
    password: [
      '',
      Validators.required
    ]
  });

  readonly labels = {
    pt: {
      title: 'Bem-vindo',
      subtitle: 'Entra na tua conta para continuares.',
      email: 'Email',
      password: 'Palavra-passe',
      emailPlaceholder: 'exemplo@email.com',
      passwordPlaceholder: 'Introduz a tua palavra-passe',
      submit: 'Entrar',
      submitting: 'A autenticar...',
      divider: 'OU',
      google: 'Continuar com Google',
      register: 'Regista-te aqui',
      noAccount: 'Ainda não tens conta?',

      invalid:
        'Introduz um email válido e uma palavra-passe.',

      failed:
        'Não foi possível iniciar sessão. Verifica as credenciais.',

      sessionFailed:
        'O servidor não confirmou uma sessão válida.',

      unavailable:
        'A autenticação ainda não está disponível no servidor.',

      locked:
        'Demasiadas tentativas falhadas. Tenta novamente dentro de alguns minutos ou recupera a tua palavra-passe.',

      forgotPassword: 'Esqueceste-te da palavra-passe?',

      googleErrors: {
        account_link_required:
          'Já existe uma conta com este email. Entra com a tua palavra-passe para associares o Google.',

        google_auth_failed:
          'Não foi possível iniciar sessão com o Google. Tenta novamente.',

        google_unavailable:
          'O Google Login está temporariamente indisponível.',

        account_disabled:
          'Esta conta encontra-se desativada.',

        google_already_linked:
          'Esta conta Google já está associada a outro utilizador.',

        google_email_mismatch:
          'O email da conta Google não corresponde ao email da tua conta LaPrizza.',

        google_link_failed:
          'Não foi possível associar a conta Google.',

        google_flow_expired:
          'A autenticação com o Google expirou. Tenta novamente.',

        google_login_cancelled:
          'Cancelaste o início de sessão com o Google. Não foi iniciada nenhuma sessão.',

        access_denied:
          'Acesso negado: a tua conta não tem permissões ativas.',

        link_session_expired:
          'A tua sessão terminou antes de concluíres a associação com o Google. Entra novamente e tenta outra vez.',

        default:
          'Ocorreu um erro durante a autenticação com o Google.'
      }
    },

    en: {
      title: 'Welcome',
      subtitle: 'Sign in to continue.',
      email: 'Email',
      password: 'Password',
      emailPlaceholder: 'example@email.com',
      passwordPlaceholder: 'Enter your password',
      submit: 'Sign in',
      submitting: 'Signing in...',
      divider: 'OR',
      google: 'Continue with Google',
      register: 'Register here',
      noAccount: "Don't have an account?",

      invalid:
        'Enter a valid email address and password.',

      failed:
        'Could not sign in. Please check your credentials.',

      sessionFailed:
        'The server did not confirm a valid session.',

      unavailable:
        'Authentication is not yet available on the server.',

      locked:
        'Too many failed attempts. Try again in a few minutes or recover your password.',

      forgotPassword: 'Forgot your password?',

      googleErrors: {
        account_link_required:
          'An account already exists with this email. Sign in with your password to link your Google account.',

        google_auth_failed:
          'Could not sign in with Google. Please try again.',

        google_unavailable:
          'Google Sign-In is temporarily unavailable.',

        account_disabled:
          'This account has been disabled.',

        google_already_linked:
          'This Google account is already linked to another user.',

        google_email_mismatch:
          'Your Google email does not match your LaPrizza account email.',

        google_link_failed:
          'Could not link your Google account.',

        google_flow_expired:
          'Your Google sign-in session has expired. Please try again.',

        google_login_cancelled:
          'You cancelled the Google sign-in. No session was started.',

        access_denied:
          'Access denied: your account has no active permissions.',

        link_session_expired:
          'Your session ended before the Google account was linked. Sign in again and retry.',

        default:
          'An error occurred during Google authentication.'
      }
    }
  };

  get text() {
    return this.labels[this.i18n.language()];
  }

  get errorMessage(): string {
    const code = this.error();
    return code ? this.text[code] : '';
  }

  get googleErrorMessage(): string {
    const errorCode =
      this.route.snapshot.queryParamMap.get('error');

    if (!errorCode) return '';

    const messages: Record<string, string> =
      this.text.googleErrors;

    return messages[errorCode] ?? messages['default'];
  }

  submit(): void {
    this.error.set('');

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('invalid');
      return;
    }

    if (this.submitting()) return;

    this.submitting.set(true);

    this.auth.login(this.form.getRawValue()).subscribe({
      next: authenticated => {
        this.submitting.set(false);

        if (!authenticated) {
          this.error.set('sessionFailed');
          return;
        }

        const destination = getLoginDestination(
          this.auth.user()?.roles
        );

        void this.router.navigateByUrl(
          this.safeReturnUrl(destination)
        );
      },

      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);

        if (error.status === 429) {
          this.error.set('locked');
          return;
        }

        this.error.set(
          error.status === 404 || error.status === 501
            ? 'unavailable'
            : 'failed'
        );
      }
    });
  }

  googleLogin(): void {
    this.error.set('');
    this.auth.startGoogleLogin();
  }

  private safeReturnUrl(
    defaultDestination: string
  ): string {
    const url =
      this.route.snapshot.queryParamMap.get('returnUrl');

    if (
      !url ||
      !url.startsWith('/') ||
      url.startsWith('//') ||
      url.includes('\\') ||
      url.startsWith('/login')
    ) {
      return defaultDestination;
    }

    const roles = this.auth.user()?.roles ?? [];

    const hasManagementAccess =
      getManagementRoles(roles).length > 0;

    const isCustomer = roles.some(
      role => role.trim().toLowerCase() === 'customer'
    );

    // A área pessoal só pode ser acedida por Customers.
    if (
      url.startsWith('/account') &&
      !isCustomer
    ) {
      return defaultDestination;
    }

    // A área de gestão exige um papel de gestão.
    if (
      url.startsWith('/management') &&
      !hasManagementAccess
    ) {
      return defaultDestination;
    }

    return url;
  }
}
