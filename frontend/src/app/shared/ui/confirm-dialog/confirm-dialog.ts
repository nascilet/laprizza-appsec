import {
  Component,
  ElementRef,
  effect,
  inject,
  viewChild
} from '@angular/core';

import { TranslocoPipe } from '@jsverse/transloco';

import { ConfirmService } from '../../../core/feedback/confirm.service';

// WEB04: confirmation dialog for actions with significant consequences.
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [TranslocoPipe],
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.scss',
  host: {
    '(document:keydown.escape)': 'cancel()'
  }
})
export class ConfirmDialog {
  readonly confirmation = inject(ConfirmService);

  private readonly cancelButton =
    viewChild<ElementRef<HTMLButtonElement>>('cancelButton');

  constructor() {
    // Focus the safe option when the dialog opens.
    effect(() => {
      this.cancelButton()?.nativeElement.focus();
    });
  }

  cancel(): void {
    this.confirmation.answer(false);
  }

  accept(): void {
    this.confirmation.answer(true);
  }
}
