
import { TestBed } from '@angular/core/testing';
import {
  provideHttpClient,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Health } from './health';

describe('Health', () => {
  let service: Health;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(Health);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should request the backend health endpoint', () => {
    const response = {
      status: 'OK',
      message: 'LaPrizza Backend is running',
    };

    let result: typeof response | undefined;

    service.check().subscribe((data) => {
      result = data;
    });

    const request = httpMock.expectOne('/api/health');

    expect(request.request.method).toBe('GET');

    request.flush(response);

    expect(result).toEqual(response);
  });
});
