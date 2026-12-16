import { Component, computed, inject, output } from '@angular/core';

import { MarkComponent } from '../mark/mark.component';
import { PLAYERS, winsNeeded } from '../match/match';
import { MatchStore } from '../match/match-store';
import { PlayerNameComponent } from '../player-name/player-name.component';
import { SquareComponent } from '../square/square.component';

@Component({
  selector: 'app-board',
  imports: [MarkComponent, PlayerNameComponent, SquareComponent],
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss',
})
export class BoardComponent {
  readonly match = inject(MatchStore);
  readonly players = PLAYERS;

  readonly rematch = output();

  readonly isEmpty = computed(() => !this.match.squares().some(Boolean));

  /** One dot for every win the match takes. */
  readonly dots = computed(() =>
    Array.from({ length: winsNeeded(this.match.bestOf()) }, (_, i) => i)
  );

  /** Whose score is highlighted: the winner, or whoever's turn it is. */
  readonly activePlayer = computed(() =>
    this.match.roundOver()
      ? this.match.roundWinner()
      : this.match.currentPlayer()
  );

  readonly status = computed(() => {
    const { match } = this;

    if (match.roundWinner()) {
      return `${match.nameOf(match.roundWinner()!)} wins`;
    }
    return match.roundOver()
      ? 'It’s a draw'
      : `${match.nameOf(match.currentPlayer())}’s turn`;
  });

  readonly action = computed(() => {
    if (this.match.matchWinner()) {
      return 'Rematch';
    }
    return this.match.roundOver() ? 'Next round' : 'Restart';
  });

  next() {
    if (this.match.matchWinner()) {
      this.rematch.emit();
    } else {
      this.match.newRound();
    }
  }
}
