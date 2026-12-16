import {
  isRoundOver,
  Match,
  MATCH_LENGTHS,
  matchWinner,
  newMatch,
  newRound,
  nextMark,
  parseMatch,
  play,
  Player,
  playerWith,
  roundWinner,
  winningLine,
  winsNeeded,
} from './match';

const start = (bestOf: Match['bestOf'] = 3, firstX: Player = 1) =>
  newMatch({ names: { 1: 'Ana', 2: 'Mihai' }, bestOf, firstX });

const playAll = (match: Match, squares: number[]) => squares.reduce(play, match);

const X_WINS = [0, 3, 1, 4, 2];
const O_WINS = [0, 3, 1, 4, 8, 5];
const DRAW = [0, 1, 2, 4, 3, 5, 7, 6, 8];

describe('a round', () => {
  it('opens with X and alternates', () => {
    const match = start();
    expect(nextMark(match)).toBe('X');
    expect(nextMark(play(match, 4))).toBe('O');
  });

  it('ignores taken squares and moves after the round is over', () => {
    const match = play(start(), 4);
    expect(play(match, 4)).toBe(match);

    const won = playAll(start(), X_WINS);
    expect(play(won, 8)).toBe(won);
  });

  it('is won with three in a row', () => {
    const match = playAll(start(), X_WINS);
    expect(winningLine(match)).toEqual([0, 1, 2]);
    expect(roundWinner(match)).toBe(1);
    expect(match.scores).toEqual({ 1: 1, 2: 0 });
  });

  it('can be a draw, which scores nothing', () => {
    const match = playAll(start(), DRAW);
    expect(isRoundOver(match)).toBe(true);
    expect(roundWinner(match)).toBeNull();
    expect(match.scores).toEqual({ 1: 0, 2: 0 });
  });

  it('keeps the same opener when restarted halfway', () => {
    const match = newRound(playAll(start(), [0, 1]));
    expect(match.round).toBe(1);
    expect(match.squares.some(Boolean)).toBe(false);
  });
});

describe('a match', () => {
  it('lets the winner of the dice roll play X first, then swaps', () => {
    const first = start(5, 2);
    expect(playerWith('X', first)).toBe(2);

    const second = newRound(playAll(first, X_WINS));
    expect(second.round).toBe(2);
    expect(playerWith('X', second)).toBe(1);
  });

  it('gives the point to the player, not to the mark', () => {
    let match = playAll(start(5), X_WINS);
    match = playAll(newRound(match), O_WINS);
    expect(match.scores).toEqual({ 1: 2, 2: 0 });
  });

  it.each(MATCH_LENGTHS)('best of %i ends at a majority', (bestOf) => {
    let match = start(bestOf);
    for (let wins = 1; wins <= winsNeeded(bestOf); wins++) {
      expect(matchWinner(match)).toBeNull();
      // Player 1 is X in odd rounds and O in even ones.
      match = playAll(match, match.round % 2 === 1 ? X_WINS : O_WINS);
      expect(match.scores[1]).toBe(wins);
      if (wins < winsNeeded(bestOf)) {
        match = newRound(match);
      }
    }
    expect(matchWinner(match)).toBe(1);
  });
});

describe('a saved match', () => {
  it('comes back exactly as it was', () => {
    const match = playAll(start(9, 2), [4, 0, 8]);
    expect(parseMatch(JSON.stringify(match))).toEqual(match);
  });

  it.each([
    null,
    '',
    'not json',
    '{}',
    '[]',
    JSON.stringify({ ...start(), bestOf: 4 }),
    JSON.stringify({ ...start(), firstX: 3 }),
    JSON.stringify({ ...start(), squares: ['X'] }),
    JSON.stringify({ ...start(), scores: { 1: 'a', 2: 0 } }),
  ])('is ignored when unusable: %s', (saved) => {
    expect(parseMatch(saved)).toBeNull();
  });
});
