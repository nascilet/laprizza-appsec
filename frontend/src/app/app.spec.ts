
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the router outlet', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('router-outlet')).not.toBeNull();

    httpMock.expectOne('/api/health').flush({
      status: 'OK',
      message: 'LaPrizza Backend is running',
    });
  });

  it('should receive the backend response', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    httpMock.expectOne('/api/health').flush({
      status: 'OK',
      message: 'LaPrizza Backend is running',
    });

    expect(
      (fixture.componentInstance as unknown as {
        apiStatus: () => string;
      }).apiStatus()
    ).toBe('LaPrizza Backend is running');
  });

  it('should handle an error when the backend is unavailable', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    httpMock.expectOne('/api/health').flush(
      { message: 'Internal Server Error' },
      {
        status: 500,
        statusText: 'Internal Server Error',
      },
    );

    expect(
      (fixture.componentInstance as unknown as {
        apiStatus: () => string;
      }).apiStatus()
    ).toBe('Não foi possível estabelecer ligação ao backend.');
  });
});
