import { Component, computed, signal } from '@angular/core';

type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';

@Component({
  selector: 'app-theme-toggle',
  template: `
    <button
      type="button"
      [attr.aria-label]="label()"
      [title]="label()"
      (click)="toggle()"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        @if (otherTheme() === 'dark') {
          <path d="M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2Z" />
        } @else {
          <circle cx="12" cy="12" r="4" />
          <path
            d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1"
          />
        }
      </svg>
    </button>
  `,
  styleUrl: './theme-toggle.component.scss',
})
export class ThemeToggleComponent {
  // The script in index.html has already picked the starting theme.
  private readonly theme = signal(
    document.documentElement.dataset['theme'] as Theme
  );

  readonly otherTheme = computed(() =>
    this.theme() === 'dark' ? 'light' : 'dark'
  );
  readonly label = computed(() => `Switch to ${this.otherTheme()} mode`);

  constructor() {
    // Keep following the system until the player picks a theme themselves.
    matchMedia('(prefers-color-scheme: dark)').addEventListener(
      'change',
      (event) => {
        if (!this.savedTheme()) {
          this.apply(event.matches ? 'dark' : 'light');
        }
      }
    );
  }

  toggle() {
    this.apply(this.otherTheme());

    try {
      localStorage.setItem(STORAGE_KEY, this.theme());
    } catch {
      // Storage can be blocked; the theme then lasts until the page reloads.
    }
  }

  private savedTheme() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  private apply(theme: Theme) {
    this.theme.set(theme);
    document.documentElement.dataset['theme'] = theme;
  }
}
