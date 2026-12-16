import { Component, computed, input } from '@angular/core';

import { MarkComponent } from '../mark/mark.component';
import { Mark, Square } from '../match/match';

@Component({
  selector: 'app-square',
  imports: [MarkComponent],
  template: `
    <button
      type="button"
      [attr.aria-label]="label() + ', ' + (value() || 'empty')"
      [attr.aria-disabled]="!playable()"
      [class.playable]="playable()"
      [class.o]="value() === 'O'"
      [class.win]="winOrder() >= 0"
      [class.faded]="gameOver() && winOrder() < 0"
      [style.--order]="winOrder()"
    >
      @if (value(); as mark) {
        <app-mark [mark]="mark" />
      } @else if (playable()) {
        <app-mark class="preview" [mark]="next()" />
      }
    </button>
  `,
  styleUrl: './square.component.scss',
})
export class SquareComponent {
  readonly label = input.required<string>();
  readonly value = input.required<Square>();
  /** The mark a click would place here, previewed on hover. */
  readonly next = input.required<Mark>();
  readonly gameOver = input.required<boolean>();
  /** Position in the winning line, or -1. */
  readonly winOrder = input.required<number>();

  readonly playable = computed(() => !this.value() && !this.gameOver());
}
