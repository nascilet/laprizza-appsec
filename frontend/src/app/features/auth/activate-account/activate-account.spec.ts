import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';

import { provideHttpClient } from '@angular/common/http';

import {
  ActivatedRoute,
  convertToParamMap
} from '@angular/router';

import { signal } from '@angular/core';

import { ActivateAccount } from './activate-account';

import { LanguagePreferenceService } from '../../../core/i18n/language-preference.service';

describe('ActivateAccount', () => {
  let fixture: ComponentFixture<ActivateAccount>;
  let component: ActivateAccount;
  let httpMock: HttpTestingController;

  let routeToken: string | null;

  const language = signal<'pt' | 'en'>('pt');

  const createComponent = () => {
    fixture = TestBed.createComponent(ActivateAccount);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    TestBed.resetTestingModule();

    routeToken = 'valid-invitation-token';
    language.set('pt');

    await TestBed.configureTestingModule({
      imports: [ActivateAccount],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),

        {
          provide: ActivatedRoute,
          useFactory: () => ({
            snapshot: {
              queryParamMap: convertToParamMap(
                routeToken ? { token: routeToken } : {}
              )
            }
          })
        },

        {
          provide: LanguagePreferenceService,
          useValue: {
            language
          }
        }
      ]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock?.verify();
  });

  // ==========================================
  // INITIALIZATION
  // ==========================================

  describe('Initialization', () => {

    it('should create the component', () => {
      createComponent();

      expect(component).toBeTruthy();

      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      request.flush({ success: true });
    });

    it('should initialize with loading status', () => {
      fixture = TestBed.createComponent(ActivateAccount);
      component = fixture.componentInstance;

      expect(component.status()).toBe('loading');
      expect(component.error()).toBeNull();
    });

    it('should activate the account when a token is present', () => {
      createComponent();

      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({
        token: 'valid-invitation-token'
      });

      request.flush({ success: true });
    });

    it('should set error status when token is missing', () => {
      routeToken = null;

      createComponent();

      expect(component.status()).toBe('error');
      expect(component.error()).toBe('invalid');

      httpMock.expectNone('/api/invitations/accept');
    });

    it('should not send an HTTP request when token is missing', () => {
      routeToken = null;

      createComponent();

      httpMock.expectNone('/api/invitations/accept');
    });
  });

  // ==========================================
  // HTTP REQUEST
  // ==========================================

  describe('Activation request', () => {

    beforeEach(() => {
      createComponent();
    });

    it('should send a POST request to accept the invitation', () => {
      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      expect(request.request.method).toBe('POST');

      request.flush({ success: true });
    });

    it('should include the invitation token in the request body', () => {
      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      expect(request.request.body).toEqual({
        token: 'valid-invitation-token'
      });

      request.flush({ success: true });
    });

    it('should send the request with credentials enabled', () => {
      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      expect(request.request.withCredentials).toBe(true);

      request.flush({ success: true });
    });
  });

  // ==========================================
  // SUCCESSFUL ACTIVATION
  // ==========================================

  describe('Successful activation', () => {

    it('should set status to success when activation succeeds', () => {
      createComponent();

      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      request.flush({ success: true });

      expect(component.status()).toBe('success');
      expect(component.error()).toBeNull();
    });

    it('should expose the success title in Portuguese', () => {
      createComponent();

      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      request.flush({ success: true });

      expect(component.text.successTitle).toBe(
        'Conta ativada!'
      );
    });

    it('should expose the success title in English', () => {
      language.set('en');

      createComponent();

      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      request.flush({ success: true });

      expect(component.text.successTitle).toBe(
        'Account activated!'
      );
    });
  });

  // ==========================================
  // ERROR HANDLING
  // ==========================================

  describe('Activation errors', () => {

    const triggerHttpError = (status: number) => {
      createComponent();

      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      request.flush(
        { message: 'Activation error' },
        {
          status,
          statusText: 'Error'
        }
      );
    };

    it('should set unavailable error when service returns 503', () => {
      triggerHttpError(503);

      expect(component.status()).toBe('error');
      expect(component.error()).toBe('unavailable');
    });

    it('should set invalid error when server returns 400', () => {
      triggerHttpError(400);

      expect(component.status()).toBe('error');
      expect(component.error()).toBe('invalid');
    });

    it('should set invalid error when server returns 404', () => {
      triggerHttpError(404);

      expect(component.status()).toBe('error');
      expect(component.error()).toBe('invalid');
    });

    it('should set failed error for unexpected HTTP errors', () => {
      triggerHttpError(500);

      expect(component.status()).toBe('error');
      expect(component.error()).toBe('failed');
    });

    it('should set failed error when server returns 401', () => {
      triggerHttpError(401);

      expect(component.status()).toBe('error');
      expect(component.error()).toBe('failed');
    });

    it('should set unavailable error when network connection fails', () => {
      createComponent();

      const request = httpMock.expectOne(
        '/api/invitations/accept'
      );

      request.error(new ProgressEvent('error'));

      expect(component.status()).toBe('error');
      expect(component.error()).toBe('unavailable');
    });
  });

  // ==========================================
  // ERROR MESSAGES
  // ==========================================

  describe('Error messages', () => {

    beforeEach(() => {
      routeToken = null;
      createComponent();
    });

    it('should return the invalid message in Portuguese', () => {
      expect(component.errorMessage).toBe(
        'O link de ativação é inválido ou já foi utilizado.'
      );
    });

    it('should return the expired message in Portuguese', () => {
      component.error.set('expired');

      expect(component.errorMessage).toBe(
        'Este convite expirou. Contacta um Administrator para receberes um novo convite.'
      );
    });

    it('should return the unavailable message in Portuguese', () => {
      component.error.set('unavailable');

      expect(component.errorMessage).toBe(
        'O serviço de ativação está temporariamente indisponível.'
      );
    });

    it('should return the failed message in Portuguese', () => {
      component.error.set('failed');

      expect(component.errorMessage).toBe(
        'Ocorreu um erro ao ativar a conta. Tenta novamente mais tarde.'
      );
    });

    it('should return an empty string when there is no error', () => {
      component.error.set(null);

      expect(component.errorMessage).toBe('');
    });

    it('should return the invalid message in English', () => {
      language.set('en');

      expect(component.errorMessage).toBe(
        'The activation link is invalid or has already been used.'
      );
    });

    it('should return the expired message in English', () => {
      language.set('en');
      component.error.set('expired');

      expect(component.errorMessage).toBe(
        'This invitation has expired. Contact an Administrator to receive a new invitation.'
      );
    });

    it('should return the unavailable message in English', () => {
      language.set('en');
      component.error.set('unavailable');

      expect(component.errorMessage).toBe(
        'The activation service is temporarily unavailable.'
      );
    });

    it('should return the failed message in English', () => {
      language.set('en');
      component.error.set('failed');

      expect(component.errorMessage).toBe(
        'An error occurred while activating your account. Please try again later.'
      );
    });
  });

  // ==========================================
  // LANGUAGE PREFERENCE
  // ==========================================

  describe('Language preference', () => {

    beforeEach(() => {
      routeToken = null;
      createComponent();
    });

    it('should return Portuguese labels when language is pt', () => {
      language.set('pt');

      expect(component.text.title).toBe(
        'Ativação da conta'
      );

      expect(component.text.login).toBe(
        'Iniciar sessão'
      );

      expect(component.text.home).toBe(
        'Voltar à página inicial'
      );
    });

    it('should return English labels when language is en', () => {
      language.set('en');

      expect(component.text.title).toBe(
        'Account activation'
      );

      expect(component.text.login).toBe(
        'Sign in'
      );

      expect(component.text.home).toBe(
        'Back to home'
      );
    });
  });
});
