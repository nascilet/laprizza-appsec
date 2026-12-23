import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'box'
  | 'list'
  | 'pizza'
  | 'ruler'
  | 'layers'
  | 'stock'
  | 'tag'
  | 'users'
  | 'search'
  | 'edit'
  | 'info'
  | 'store'
  | 'dashboard'
  | 'grid'
  | 'alert'
  | 'book'
  | 'monitor'
  | 'settings'
  | 'chart'
  | 'truck'
  | 'shield'
  | 'mail'
  | 'lock'
  | 'folder'
  | 'upload'
  | 'check-circle'
  | 'home'
  | 'user'
  | 'leaf'
  | 'egg'
  | 'wheat'
  | 'milk'
  | 'peanut'
  | 'soy'
  | 'fish'
  | 'nut'
  | 'shrimp'
  | 'sesame'
  | 'celery'
  | 'mustard'
  | 'lupin'
  | 'sulphites'
  | 'mollusc'
  | 'receipt'
  | 'cart'
  | 'check-square'
  | 'file'
  | 'logout'
  | 'arrow-right';

// Line icons shared by the management and account areas (WEB02): navigation,
// dashboard shortcuts, card headers and empty states. Purely decorative: always hidden from assistive technology,
// the text next to the icon carries the meaning.
@Component({
  selector: 'app-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', class: 'app-icon' },
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      @switch (name()) {
        @case ('box') {
          <path d="M12 2.8 20 7v10l-8 4.2L4 17V7z" />
          <path d="M4 7l8 4.2L20 7M12 11.2v10" />
        }
        @case ('list') {
          <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
          <path d="M8 8.5h8M8 12h8M8 15.5h8" />
        }
        @case ('pizza') {
          <path d="M12 21 3.4 6.2a15 15 0 0 1 17.2 0z" />
          <path d="M5.2 9.3a12 12 0 0 1 13.6 0" />
          <circle cx="10" cy="12" r="1" />
          <circle cx="14" cy="14.5" r="1" />
        }
        @case ('ruler') {
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 3.5v4M12 16.5v4" />
        }
        @case ('layers') {
          <path d="M12 3 21 8l-9 5-9-5z" />
          <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
        }
        @case ('stock') {
          <rect x="3.5" y="4" width="17" height="5" rx="1.5" />
          <path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4" />
        }
        @case ('tag') {
          <path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l7.9 7.9a1 1 0 0 1 0 1.4l-7.7 7.7a1 1 0 0 1-1.4 0z" />
          <circle cx="8.3" cy="8.3" r="1.4" />
        }
        @case ('users') {
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.5a6.5 6.5 0 0 1 3 5.5" />
        }
        @case ('search') {
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.4-4.4" />
        }
        @case ('edit') {
          <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
          <path d="m13.5 6.5 4 4" />
        }
        @case ('info') {
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 11v5M12 8h.01" />
        }
        @case ('store') {
          <path d="M4 9.5V20h16V9.5M3 9.5 4.6 4h14.8L21 9.5z" />
          <path d="M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M10 20v-5h4v5" />
        }
        @case ('dashboard') {
          <rect x="3.5" y="3.5" width="7" height="9" rx="1.5" />
          <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" />
          <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" />
          <rect x="3.5" y="15.5" width="7" height="5" rx="1.5" />
        }
        @case ('grid') {
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
        }
        @case ('alert') {
          <path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
          <path d="M12 9.5v4M12 17h.01" />
        }
        @case ('book') {
          <path d="M4 5.5A2 2 0 0 1 6 3.5h14v14H6a2 2 0 0 0-2 2z" />
          <path d="M4 19.5a2 2 0 0 0 2 2h14v-4M8.5 8h7" />
        }
        @case ('monitor') {
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8.5 20h7M12 16v4" />
        }
        @case ('settings') {
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
        }
        @case ('chart') {
          <path d="M3.5 20.5h17" />
          <path d="m4.5 16 5-5.5 4 3.5 6-7.5" />
          <path d="M15.5 6.5h4v4" />
        }
        @case ('truck') {
          <path d="M2.5 6.5h11v10h-11zM13.5 10h4l3 3.5v3h-7" />
          <circle cx="7" cy="18" r="1.8" />
          <circle cx="17" cy="18" r="1.8" />
        }
        @case ('shield') {
          <path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z" />
          <path d="m9 12 2 2 4-4" />
        }
        @case ('mail') {
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3.5 6.5 8.5 6.5 8.5-6.5" />
        }
        @case ('lock') {
          <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
          <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2" />
        }
        @case ('upload') {
          <path d="M12 15.5V4M7.5 8.5 12 4l4.5 4.5" />
          <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
        }
        @case ('check-circle') {
          <circle cx="12" cy="12" r="8.5" />
          <path d="m8 12 2.5 2.5L16 9" />
        }
        @case ('home') {
          <path d="m3 10 9-7 9 7" />
          <path d="M5 9v11.5h14V9M9.5 20.5v-6.5h5v6.5" />
        }
        @case ('user') {
          <circle cx="12" cy="7.5" r="4" />
          <path d="M4 21v-1.5a8 8 0 0 1 16 0V21" />
        }
        @case ('leaf') {
          <path d="M20 4C10 4 4 9 4 16a4 4 0 0 0 4 4c7 0 12-6 12-16Z" />
          <path d="M4 20c3-5 7-8 12-11" />
        }
        @case ('receipt') {
          <path d="M5 3h14v18l-3-2-4 2-4-2-3 2z" />
          <path d="M9 8h6M9 12h6M9 16h4" />
        }
        @case ('cart') {
          <circle cx="9.5" cy="20" r="1.2" />
          <circle cx="17.5" cy="20" r="1.2" />
          <path d="M2.5 3.5h3l2.4 11.2a1.8 1.8 0 0 0 1.8 1.4h7.9a1.8 1.8 0 0 0 1.8-1.4L21 7.5H6.4" />
        }
        @case ('check-square') {
          <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
          <path d="m8 12 3 3 5-6" />
        }
        @case ('file') {
          <path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z" />
          <path d="M14 2.5V8h5.5M8.5 13h7M8.5 17h5" />
        }
        @case ('logout') {
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="m16 17 5-5-5-5M21 12H9" />
        }
        @case ('arrow-right') {
          <path d="M4 12h16M13 5l7 7-7 7" />
        }
        @case ('egg') {
          <path d="M12 3c3.6 0 6.5 5.4 6.5 10a6.5 6.5 0 0 1-13 0C5.5 8.4 8.4 3 12 3z" />
        }
        @case ('wheat') {
          <path d="M12 21V8" />
          <path d="M12 8c-2.2-.4-3.4-2-3.4-4.3 2.2.3 3.4 1.9 3.4 4.3zm0 0c2.2-.4 3.4-2 3.4-4.3-2.2.3-3.4 1.9-3.4 4.3z" />
          <path d="M12 13c-2.4-.3-3.8-1.9-3.8-4.3 2.4.3 3.8 1.9 3.8 4.3zm0 0c2.4-.3 3.8-1.9 3.8-4.3-2.4.3-3.8 1.9-3.8 4.3z" />
          <path d="M12 18c-2.4-.3-3.8-1.9-3.8-4.3 2.4.3 3.8 1.9 3.8 4.3zm0 0c2.4-.3 3.8-1.9 3.8-4.3-2.4.3-3.8 1.9-3.8 4.3z" />
        }
        @case ('milk') {
          <path d="M9.5 2.5h5v3l2 3.5v11a1.5 1.5 0 0 1-1.5 1.5H9a1.5 1.5 0 0 1-1.5-1.5V9l2-3.5z" />
          <path d="M9.5 5.5h5M7.5 12h9" />
        }
        @case ('peanut') {
          <path d="M14.8 3.6a4.4 4.4 0 0 1 5.6 5.6c-.6 1.6-2 2.3-3 3.2-.9.9-.9 2.2-1.6 3.6a5 5 0 1 1-6.8-6.8c1.4-.7 2.7-.7 3.6-1.6.9-1 1.6-2.4 2.2-4z" />
          <path d="M8.5 15.5l.01 0M15.5 8.5l.01 0" />
        }
        @case ('soy') {
          <path d="M5 19c-1.5-1.5-1.5-4 0-5.5l8.5-8.5c1.5-1.5 4-1.5 5.5 0s1.5 4 0 5.5L10.5 19c-1.5 1.5-4 1.5-5.5 0z" />
          <circle cx="8" cy="16" r="1.4" />
          <circle cx="12" cy="12" r="1.4" />
          <circle cx="16" cy="8" r="1.4" />
        }
        @case ('fish') {
          <path d="M3 12c2.5-4 6-5.5 9.5-5.5 3.5 0 6 2.5 7.5 5.5-1.5 3-4 5.5-7.5 5.5S5.5 16 3 12z" />
          <path d="M3 12 1.5 8.5M3 12l-1.5 3.5" />
          <circle cx="16" cy="11" r=".6" />
        }
        @case ('nut') {
          <path d="M5 10h14c0 5.5-3.2 10.5-7 10.5S5 15.5 5 10z" />
          <path d="M4 10a8 5 0 0 1 16 0zM12 5V2.5" />
        }
        @case ('shrimp') {
          <path d="M15 5a6.5 6.5 0 0 1 0 13c-2.6 0-4.4-1.8-5.6-4L8 10" />
          <path d="M15 5c-2.8 0-5 1.9-5.8 4.6M12 18l-2.5 2.5M8 10 3.5 8M8 10l-4 3" />
        }
        @case ('sesame') {
          <ellipse cx="8" cy="9" rx="2" ry="3.2" transform="rotate(-25 8 9)" />
          <ellipse cx="16" cy="9" rx="2" ry="3.2" transform="rotate(25 16 9)" />
          <ellipse cx="12" cy="16" rx="2" ry="3.2" />
        }
        @case ('celery') {
          <path d="M9 21c-.6-4-.6-8 0-12M12 21V8M15 21c.6-4 .6-8 0-12" />
          <path d="M12 8c-1.8-.6-2.8-2.2-2.6-4.4 1.8.4 2.8 2 2.6 4.4zm0 0c1.8-.6 2.8-2.2 2.6-4.4-1.8.4-2.8 2-2.6 4.4z" />
          <path d="M9 9c-1.6-.2-2.8-1.4-3-3.2M15 9c1.6-.2 2.8-1.4 3-3.2" />
        }
        @case ('mustard') {
          <path d="M10.5 2.5h3l.5 4h-4z" />
          <path d="M10 6.5h4l1.5 3V20a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 8.5 20V9.5z" />
          <path d="M8.5 13h7" />
        }
        @case ('lupin') {
          <path d="M5 19C5 11 11 5 19 5c0 8-6 14-14 14z" />
          <circle cx="9.5" cy="14.5" r="1.4" />
          <circle cx="12.5" cy="11.5" r="1.4" />
          <circle cx="15.5" cy="8.5" r="1.4" />
        }
        @case ('sulphites') {
          <path d="M7 3h10l-.6 5.5a4.4 4.4 0 0 1-8.8 0z" />
          <path d="M12 13v7M8.5 21h7M7.4 7h9.2" />
        }
        @case ('mollusc') {
          <path d="M12 20.5 3.5 9.5C5.5 5.5 8.5 3.5 12 3.5s6.5 2 8.5 6z" />
          <path d="M12 20.5V3.5M12 20.5 7.5 5M12 20.5 16.5 5M12 20.5 4.8 7.3M12 20.5l7.2-13.2" />
        }
        @case ('folder') {
          <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.5h8.4A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      width: 1em;
      height: 1em;
      flex: none;
    }

    svg {
      width: 100%;
      height: 100%;
    }
  `
})
export class Icon {
  readonly name = input.required<IconName>();
}
