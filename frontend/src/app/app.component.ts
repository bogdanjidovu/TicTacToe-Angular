import { afterNextRender, Component, inject, viewChild } from '@angular/core';

import { BoardComponent } from './board/board.component';
import { MatchResultComponent } from './match-result/match-result.component';
import { MatchSetupComponent } from './match-setup/match-setup.component';
import { MatchStore } from './match/match-store';
import { ThemeToggleComponent } from './theme-toggle/theme-toggle.component';

@Component({
  selector: 'app-root',
  imports: [
    BoardComponent,
    MatchResultComponent,
    MatchSetupComponent,
    ThemeToggleComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  readonly setup = viewChild.required(MatchSetupComponent);

  constructor() {
    const { started } = inject(MatchStore);

    afterNextRender(() => {
      if (!started()) {
        this.setup().open('names');
      }
    });
  }
}
