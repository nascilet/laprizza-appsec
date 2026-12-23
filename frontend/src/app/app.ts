
import { Component, inject, signal, OnInit } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Health } from './core/api/health';
import { ConfirmDialog } from './shared/ui/confirm-dialog/confirm-dialog';
import { FeedbackOutlet } from './shared/ui/feedback-outlet/feedback-outlet';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, FeedbackOutlet, ConfirmDialog],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  private readonly healthService = inject(Health);

  protected readonly apiStatus = signal('A verificar ligação ao backend...');

  ngOnInit(): void {
    this.healthService.check().subscribe({
      next: (response) => {
        this.apiStatus.set(response.message);
      },
      error: () => {
        this.apiStatus.set('Não foi possível estabelecer ligação ao backend.');
      },
    });
  }
}
