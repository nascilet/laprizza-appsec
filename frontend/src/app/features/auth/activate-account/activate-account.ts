
import {
  Component,
  inject,
  OnInit,
  signal
} from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { LanguagePreferenceService } from '../../../core/i18n/language-preference.service';
import { AccountActivationService } from '../../../core/auth/account-activation.service';

type ActivationStatus = 'loading' | 'success' | 'error';

type ActivationError =
  | 'invalid'
  | 'expired'
  | 'unavailable'
  | 'failed';

@Component({
  selector: 'app-activate-account',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './activate-account.html',
  styleUrl: './activate-account.scss'
})
export class ActivateAccount implements OnInit {
  readonly i18n = inject(LanguagePreferenceService);

  private readonly activation = inject(AccountActivationService);
  private readonly route = inject(ActivatedRoute);

  readonly status = signal<ActivationStatus>('loading');
  readonly error = signal<ActivationError | null>(null);

  readonly labels = {
    pt: {
      title: 'Ativação da conta',
      loading: 'A validar o convite e a ativar a tua conta...',
      successTitle: 'Conta ativada!',
      successMessage:
        'A tua conta LaPrizza foi ativada com sucesso. Já podes iniciar sessão.',
      errorTitle: 'Não foi possível ativar a conta.',
      invalid:
        'O link de ativação é inválido ou já foi utilizado.',
      expired:
        'Este convite expirou. Contacta um Administrator para receberes um novo convite.',
      unavailable:
        'O serviço de ativação está temporariamente indisponível.',
      failed:
        'Ocorreu um erro ao ativar a conta. Tenta novamente mais tarde.',
      login: 'Iniciar sessão',
      home: 'Voltar à página inicial'
    },

    en: {
      title: 'Account activation',
      loading: 'Validating the invitation and activating your account...',
      successTitle: 'Account activated!',
      successMessage:
        'Your LaPrizza account has been successfully activated. You can now sign in.',
      errorTitle: 'Could not activate the account.',
      invalid:
        'The activation link is invalid or has already been used.',
      expired:
        'This invitation has expired. Contact an Administrator to receive a new invitation.',
      unavailable:
        'The activation service is temporarily unavailable.',
      failed:
        'An error occurred while activating your account. Please try again later.',
      login: 'Sign in',
      home: 'Back to home'
    }
  };

  get text() {
    return this.labels[this.i18n.language()];
  }

  get errorMessage(): string {
    const code = this.error();

    return code ? this.text[code] : '';
  }

  ngOnInit(): void {
    const token = this.route.snapshot.queryParamMap.get('token');

    if (!token) {
      this.status.set('error');
      this.error.set('invalid');
      return;
    }

    this.activate(token);
  }

  private activate(token: string): void {
    this.activation.acceptInvitation(token).subscribe({
      next: () => {
        this.status.set('success');
      },

      error: (err: HttpErrorResponse) => {
        console.error(
          'Erro ao ativar conta:',
          err.status,
          err.error
        );

        this.status.set('error');

        if (err.status === 0 || err.status === 503) {
          this.error.set('unavailable');
        } else if (err.status === 400 || err.status === 404) {
          this.error.set('invalid');
        } else {
          this.error.set('failed');
        }
      }
    });
  }
}
