import { TestBed } from '@angular/core/testing';
import { FormControl, Validators } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { FieldError } from './field-error';

describe('FieldError', () => {
  function render(control: FormControl) {
    TestBed.configureTestingModule({
      imports: [
        FieldError,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ]
    });

    const fixture = TestBed.createComponent(FieldError);
    fixture.componentRef.setInput('control', control);
    fixture.componentRef.setInput('errorId', 'name-error');
    fixture.detectChanges();

    return fixture;
  }

  it('should stay hidden until the user interacts with the field', () => {
    const fixture = render(new FormControl('', { nonNullable: true, validators: Validators.required }));

    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  it('should explain the error once the field is touched', () => {
    const control = new FormControl('', { nonNullable: true, validators: Validators.required });
    const fixture = render(control);

    control.markAsTouched();
    fixture.detectChanges();

    const error = (fixture.nativeElement as HTMLElement).querySelector('#name-error');
    expect(error?.textContent).toContain('forms.errors.required');
  });

  it('should report the maximum length', () => {
    const control = new FormControl('', { nonNullable: true, validators: Validators.maxLength(3) });
    const fixture = render(control);

    control.setValue('abcd');
    control.markAsDirty();
    fixture.detectChanges();

    expect(fixture.componentInstance.message()).toEqual({
      key: 'forms.errors.maxLength',
      params: { max: 3 }
    });
  });

  it('should report the minimum value', () => {
    const control = new FormControl(-1, { validators: Validators.min(0) });
    const fixture = render(control);

    control.markAsTouched();
    fixture.detectChanges();

    expect(fixture.componentInstance.message()).toEqual({
      key: 'forms.errors.min',
      params: { min: 0 }
    });
  });
});
