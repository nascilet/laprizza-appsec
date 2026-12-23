import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { AllergenNamePipe } from '../../../management/allergens/allergen-name';

import { CatalogueEntry } from '../../../management/catalogue/catalogue.service';
import { Icon } from '../../../../shared/ui/icon/icon';
import { canBeOrdered, startingPrice } from '../../catalogue-prices';

// Product cards of the public catalogue (BCK11), shared by the menu of the
// home page and the order page (WEB08). A card opens the product's details;
// with `ordering`, pizzas are used through their "Customize" and "Order"
// buttons instead, and the other products still open their details.
@Component({
  selector: 'app-catalogue-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, Icon, AllergenNamePipe],
  templateUrl: './catalogue-grid.html',
  styleUrl: './catalogue-grid.scss'
})
export class CatalogueGrid {
  readonly entries = input.required<CatalogueEntry[]>();
  // The order page: ordering actions on the cards of pizzas.
  readonly ordering = input(false);

  readonly opened = output<CatalogueEntry>();
  readonly customize = output<CatalogueEntry>();

  readonly startingPrice = startingPrice;
  readonly canBeOrdered = canBeOrdered;

  isUnavailable(entry: CatalogueEntry): boolean {
    return entry.availability === 'UNAVAILABLE';
  }
}
