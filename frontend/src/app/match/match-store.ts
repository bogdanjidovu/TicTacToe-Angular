import { computed, Injectable, signal } from '@angular/core';

import {
  isRoundOver,
  Mark,
  Match,
  matchWinner,
  MatchSetup,
  newMatch,
  newRound,
  nextMark,
  parseMatch,
  play,
  Player,
  playerWith,
  roundWinner,
  winningLine,
} from './match';

const STORAGE_KEY = 'match';

/** The match being played. Saved after every change, so it survives a refresh. */
@Injectable({ providedIn: 'root' })
export class MatchStore {
  private readonly saved = load();
  private readonly match = signal(
    this.saved ??
      newMatch({ names: { 1: '', 2: '' }, bestOf: 3, firstX: 1 })
  );

  /** Whether there is a match to go back to. */
  readonly started = signal(!!this.saved);

  readonly names = computed(() => this.match().names);
  readonly bestOf = computed(() => this.match().bestOf);
  readonly round = computed(() => this.match().round);
  readonly scores = computed(() => this.match().scores);
  readonly squares = computed(() => this.match().squares);

  readonly nextMark = computed(() => nextMark(this.match()));
  readonly currentPlayer = computed(() => this.playerWith(this.nextMark()));
  readonly winningLine = computed(() => winningLine(this.match()));
  readonly roundWinner = computed(() => roundWinner(this.match()));
  readonly roundOver = computed(() => isRoundOver(this.match()));
  readonly matchWinner = computed(() => matchWinner(this.match()));

  nameOf(player: Player) {
    return this.names()[player] || `Player ${player}`;
  }

  markOf(player: Player): Mark {
    return this.playerWith('X') === player ? 'X' : 'O';
  }

  start(setup: MatchSetup) {
    this.change(newMatch(setup));
  }

  play(square: number) {
    this.change(play(this.match(), square));
  }

  newRound() {
    this.change(newRound(this.match()));
  }

  rename(player: Player, name: string) {
    this.change({
      ...this.match(),
      names: { ...this.names(), [player]: name },
    });
  }

  private playerWith(mark: Mark) {
    return playerWith(mark, this.match());
  }

  private change(match: Match) {
    this.match.set(match);
    this.started.set(true);

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(match));
    } catch {
      // Storage can be blocked; the match then lasts until the page reloads.
    }
  }
}

function load() {
  try {
    return parseMatch(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}
