import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { DiceStage } from '../dice/dice-stage';
import { MarkComponent } from '../mark/mark.component';
import { otherPlayer, Player, PLAYERS } from '../match/match';

type Rolls = Record<Player, number[] | null>;

const sum = (roll: number[]) => roll.reduce((total, value) => total + value, 0);

/** Each player throws two dice; the highest total plays X first. */
@Component({
  selector: 'app-dice-roll',
  imports: [MarkComponent],
  templateUrl: './dice-roll.component.html',
  styleUrl: './dice-roll.component.scss',
})
export class DiceRollComponent {
  readonly players = PLAYERS;
  readonly sum = sum;

  readonly names = input.required<Record<Player, string>>();
  readonly backLabel = input.required<string>();

  readonly back = output();
  /** Emits the player who won the roll. */
  readonly done = output<Player>();

  readonly turn = signal<Player>(1);
  readonly rolling = signal(false);
  readonly rolls = signal<Rolls>({ 1: null, 2: null });

  readonly untouched = computed(
    () => !this.rolling() && !this.rolls()[1] && !this.rolls()[2]
  );

  /** Player 1's lead over player 2, once both have rolled. */
  private readonly lead = computed(() => {
    const { 1: first, 2: second } = this.rolls();
    return first && second ? sum(first) - sum(second) : null;
  });
  readonly tied = computed(() => this.lead() === 0);
  readonly winner = computed<Player | null>(() =>
    this.lead() ? (this.lead()! > 0 ? 1 : 2) : null
  );

  readonly title = computed(() => {
    if (this.winner()) {
      return `${this.names()[this.winner()!]} goes first`;
    }
    return this.tied() ? 'It’s a tie!' : 'Who goes first?';
  });

  readonly message = computed(() => {
    const names = this.names();
    const { 1: first, 2: second } = this.rolls();
    const winner = this.winner();

    if (winner) {
      return `${names[winner]} plays X. After that, you swap marks every round.`;
    }
    if (this.tied()) {
      return `You both rolled ${sum(first!)}. Roll again.`;
    }
    if (first && !second) {
      return `${names[1]} rolled ${sum(first)}. Can ${names[2]} beat it?`;
    }
    return 'The highest roll plays X first.';
  });

  readonly action = computed(() => {
    if (this.rolling()) {
      return 'Rolling…';
    }
    return this.winner()
      ? 'Start match'
      : `Roll for ${this.names()[this.turn()]}`;
  });

  private readonly canvas =
    viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private stage?: DiceStage;

  constructor() {
    afterNextRender(() => {
      this.stage = new DiceStage(
        this.canvas().nativeElement,
        matchMedia('(prefers-reduced-motion: reduce)').matches
      );
      this.stage.lift(1);
    });
    inject(DestroyRef).onDestroy(() => this.stage?.destroy());
  }

  async next() {
    if (this.rolling() || !this.stage) {
      return;
    }
    if (this.winner()) {
      this.done.emit(this.winner()!);
      return;
    }

    const player = this.turn();
    if (player === 1) {
      this.rolls.set({ 1: null, 2: null });
    }

    this.rolling.set(true);
    const roll = await this.stage.roll(player);
    this.rolls.update((rolls) => ({ ...rolls, [player]: roll }));
    this.rolling.set(false);

    if (this.winner()) {
      this.stage.celebrate(this.winner()!);
    } else {
      this.turn.set(otherPlayer(player));
      this.stage.lift(this.turn());
    }
  }
}
