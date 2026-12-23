import { TranslocoPipe } from '@jsverse/transloco';

import {
  Component,
  inject,
  OnInit,
  signal
} from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';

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

import { LanguagePreferenceService } from '../../../core/i18n/language-preference.service';
import { RegistrationService } from '../../../core/auth/registration.service';

type RegisterError =
  | 'invalid'
  | 'exists'
  | 'failed'
  | 'unavailable'
  | 'expired'
  | 'invalidPhone'
  | '';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslocoPipe
  ],
  templateUrl: './register.html',
  styleUrl: '../login/login.scss'
})
export class Register implements OnInit {
  readonly i18n = inject(
    LanguagePreferenceService
  );

  private readonly registration = inject(RegistrationService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly googleMode = signal(false);
  readonly loadingGoogle = signal(false);
  readonly submitting = signal(false);

  readonly error = signal<RegisterError>('');

  readonly form = this.fb.nonNullable.group({
    name: [
      '',
      Validators.required
    ],
    email: [
      '',
      [
        Validators.required,
        Validators.email
      ]
    ],
    phoneNumber: [
      '',
      Validators.required
    ],
    password: [
      '',
      [
        Validators.required,
        Validators.minLength(8)
      ]
    ]
  });

  readonly labels = {
    pt: {
      title: 'Criar conta',
      subtitle: 'Regista-te na LaPrizza.',

      googleSubtitle:
        'Confirma os teus dados Google e introduz o telefone.',

      name: 'Nome',
      email: 'Email',
      phone: 'Telefone',
      password: 'Palavra-passe',

      submit: 'Criar conta',
      complete: 'Concluir registo',
      submitting: 'A registar...',

      alreadyHaveAccount: 'Já tens uma conta?',
      signIn: 'Entra aqui',

      invalid:
        'Preenche os campos corretamente. A palavra-passe deve ter pelo menos 8 caracteres.',

      exists:
        'Já existe uma conta com este email.',

      failed:
        'Não foi possível concluir o registo. Tenta novamente.',

      unavailable:
        'O serviço de registo está temporariamente indisponível.',

      expired:
        'O registo Google expirou ou deixou de ser válido. Volta a iniciar sessão com Google.',

      invalidPhone:
        'Introduz um número de telefone válido.'
    },

    en: {
      title: 'Create account',
      subtitle: 'Register with LaPrizza.',

      googleSubtitle:
        'Confirm your Google details and enter your phone number.',

      name: 'Name',
      email: 'Email',
      phone: 'Phone number',
      password: 'Password',

      submit: 'Create account',
      complete: 'Complete registration',
      submitting: 'Registering...',

      alreadyHaveAccount: 'Already have an account?',
      signIn: 'Sign in here',

      invalid:
        'Complete all fields correctly. Password must be at least 8 characters.',

      exists:
        'An account with this email already exists.',

      failed:
        'Could not complete registration. Please try again.',

      unavailable:
        'The registration service is temporarily unavailable.',

      expired:
        'Google registration has expired or is no longer valid. Please sign in with Google again.',

      invalidPhone:
        'Enter a valid phone number.'
    }
  };

  get text() {
    return this.labels[this.i18n.language()];
  }

  get errorMessage(): string {
    const code = this.error();

    return code
      ? this.text[code]
      : '';
  }

  ngOnInit(): void {
    const google =
      this.route.snapshot.queryParamMap.get(
        'google'
      );

    if (google !== '1') {
      return;
    }

    this.googleMode.set(true);
    this.loadGoogleRegistration();
  }

  private loadGoogleRegistration(): void {
    this.loadingGoogle.set(true);
    this.error.set('');

    // No registo Google, estes dados vêm
    // da identidade verificada pelo backend.
    this.form.controls.name.disable();
    this.form.controls.email.disable();
    this.form.controls.password.disable();

    this.registration.getGoogleRegistrationIdentity().subscribe({
      next: identity => {
        this.form.patchValue({
          name: identity.name,
          email: identity.email
        });

        this.loadingGoogle.set(false);
      },

      error: (err: HttpErrorResponse) => {
        this.loadingGoogle.set(false);

        console.error(
          'Erro ao consultar registo Google:',
          err.status,
          err.error
        );

        if (err.status === 401) {
          this.error.set('expired');
        } else if (
          err.status === 404 ||
          err.status === 501
        ) {
          this.error.set('unavailable');
        } else {
          this.error.set('failed');
        }
      }
    });
  }

  submit(): void {
    if (
      this.submitting() ||
      this.loadingGoogle()
    ) {
      return;
    }

    // Se a identidade Google não foi
    // recuperada, não permitir o registo.
    if (
      this.googleMode() &&
      (
        this.error() === 'expired' ||
        this.error() === 'unavailable' ||
        this.error() === 'failed'
      )
    ) {
      return;
    }

    this.error.set('');

    if (this.form.invalid) {
      this.form.markAllAsTouched();

      this.error.set(
        this.googleMode()
          ? 'invalidPhone'
          : 'invalid'
      );

      return;
    }

    this.submitting.set(true);

    const google = this.googleMode();

    const request$ = google
      ? this.registration.completeGoogleRegistration(
          this.form.controls.phoneNumber.value.trim()
        )
      : this.registration.registerLocal(this.form.getRawValue());

    request$.subscribe({
      next: () => {
        this.submitting.set(false);

        void this.router.navigateByUrl(
          google
            ? '/account'
            : '/login'
        );
      },

      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);

        console.error(
          'Erro ao concluir registo:',
          err.status,
          err.error
        );

        if (err.status === 409) {
          this.error.set('exists');
        } else if (
          google &&
          err.status === 401
        ) {
          this.error.set('expired');
        } else if (
          google &&
          err.status === 400
        ) {
          this.error.set('invalidPhone');
        } else if (
          err.status === 404 ||
          err.status === 501
        ) {
          this.error.set('unavailable');
        } else {
          this.error.set('failed');
        }
      }
    });
  }
}
