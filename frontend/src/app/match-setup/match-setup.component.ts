import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';

import { DiceRollComponent } from '../dice-roll/dice-roll.component';
import { MATCH_LENGTHS, Player, PLAYERS, winsNeeded } from '../match/match';
import { MatchStore } from '../match/match-store';
import { MAX_NAME_LENGTH } from '../player-name/player-name.component';

const STEPS = ['names', 'length', 'dice'] as const;
type Step = (typeof STEPS)[number];

/** Sets up a match: who is playing, how long it is, and who starts. */
@Component({
  selector: 'app-match-setup',
  imports: [DiceRollComponent],
  templateUrl: './match-setup.component.html',
  styleUrl: './match-setup.component.scss',
})
export class MatchSetupComponent {
  readonly match = inject(MatchStore);
  readonly steps = STEPS;
  readonly players = PLAYERS;
  readonly lengths = MATCH_LENGTHS;
  readonly winsNeeded = winsNeeded;
  readonly maxNameLength = MAX_NAME_LENGTH;

  /** The step on screen; null while the dialog is closed. */
  readonly step = signal<Step | null>(null);
  readonly names = signal(this.match.names());
  readonly bestOf = signal(this.match.bestOf());

  /** A rematch goes straight to the dice, so it has no steps to show. */
  readonly firstStep = signal<Step>('names');

  readonly displayNames = computed<Record<Player, string>>(() => ({
    1: this.names()[1].trim() || 'Player 1',
    2: this.names()[2].trim() || 'Player 2',
  }));

  private readonly dialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly nameFields =
    viewChildren<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterRenderEffect(() => {
      if (this.step()) {
        this.dialog()
          .nativeElement.querySelector<HTMLElement>('[data-focus]')
          ?.focus();
      }
    });
  }

  open(step: Step) {
    this.names.set(this.match.names());
    this.bestOf.set(this.match.bestOf());
    this.firstStep.set(step);
    this.step.set(step);
    this.dialog().nativeElement.showModal();
  }

  close() {
    this.dialog().nativeElement.close();
  }

  onClose() {
    // This event comes late: the dialog may already be open again.
    if (!this.dialog().nativeElement.open) {
      this.step.set(null);
    }
  }

  rename(player: Player, name: string) {
    this.names.update((names) => ({ ...names, [player]: name }));
  }

  /** Enter in the first name moves on to the second, not to the next step. */
  onEnter(player: Player, event: Event) {
    if (player === 1) {
      event.preventDefault();
      this.nameFields()[1].nativeElement.focus();
    }
  }

  /** For forms, which would otherwise reload the page. */
  goTo(step: Step, event: Event) {
    event.preventDefault();
    this.step.set(step);
  }

  finish(firstX: Player) {
    const names = this.names();
    this.match.start({
      names: { 1: names[1].trim(), 2: names[2].trim() },
      bestOf: this.bestOf(),
      firstX,
    });
    this.close();
  }
}
