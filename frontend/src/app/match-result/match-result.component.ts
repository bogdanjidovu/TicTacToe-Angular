import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';

import { otherPlayer } from '../match/match';
import { MatchStore } from '../match/match-store';
import { throwConfetti } from './confetti';

/** Long enough to see the winning squares light up first. */
const DELAY = 1200;

/** Announces who won the match. */
@Component({
  selector: 'app-match-result',
  templateUrl: './match-result.component.html',
  styleUrl: './match-result.component.scss',
})
export class MatchResultComponent {
  readonly match = inject(MatchStore);

  readonly rematch = output();
  readonly newMatch = output();

  readonly result = computed(() => {
    const winner = this.match.matchWinner();
    if (!winner) {
      return null;
    }

    const loser = otherPlayer(winner);
    return {
      winner: this.match.nameOf(winner),
      loser: this.match.nameOf(loser),
      won: this.match.scores()[winner],
      lost: this.match.scores()[loser],
    };
  });

  private readonly dialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly confetti =
    viewChild.required<ElementRef<HTMLCanvasElement>>('confetti');
  private readonly isWon = computed(() => !!this.match.matchWinner());
  private stopConfetti = () => {};

  constructor() {
    effect((onCleanup) => {
      if (this.isWon()) {
        const timer = setTimeout(() => this.open(), DELAY);
        onCleanup(() => clearTimeout(timer));
      }
    });
  }

  choose(option: 'rematch' | 'newMatch') {
    this.dialog().nativeElement.close();
    this[option].emit();
  }

  onClose() {
    this.stopConfetti();
  }

  private open() {
    // The players may already be setting up their next match.
    if (document.querySelector('dialog[open]')) {
      return;
    }

    this.dialog().nativeElement.showModal();

    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const canvas = this.confetti().nativeElement;
      const theme = getComputedStyle(canvas);
      this.stopConfetti = throwConfetti(canvas, {
        x: theme.getPropertyValue('--mark-x'),
        o: theme.getPropertyValue('--mark-o'),
      });
    }
  }
}
