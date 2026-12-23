import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { AccountSidebar } from '../components/account-sidebar/account-sidebar';

@Component({
  selector: 'app-account-page',
  standalone: true,
  imports: [RouterOutlet, TranslocoPipe, AccountSidebar],
  templateUrl: './account-page.html',
  styleUrl: './account-page.scss',
})
export class AccountPage {}
