/** The rules of a match, kept free of anything to do with the page. */
export type Mark = 'X' | 'O';
export type Player = 1 | 2;
export type Square = Mark | null;

export const PLAYERS: readonly Player[] = [1, 2];
export const MATCH_LENGTHS = [3, 5, 9, 21] as const;
export type MatchLength = (typeof MATCH_LENGTHS)[number];

export interface MatchSetup {
  /** Custom names; empty until a player sets one. */
  names: Record<Player, string>;
  bestOf: MatchLength;
  /** Plays X in the first round. The players then swap marks every round. */
  firstX: Player;
}

export interface Match extends MatchSetup {
  round: number;
  scores: Record<Player, number>;
  squares: readonly Square[];
}

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const EMPTY_BOARD: readonly Square[] = Array(9).fill(null);

export const newMatch = (setup: MatchSetup): Match => ({
  ...setup,
  round: 1,
  scores: { 1: 0, 2: 0 },
  squares: EMPTY_BOARD,
});

export const winsNeeded = (bestOf: MatchLength) => (bestOf + 1) / 2;

export const otherPlayer = (player: Player): Player => (player === 1 ? 2 : 1);

export function playerWith(mark: Mark, { firstX, round }: Match): Player {
  const x = round % 2 === 1 ? firstX : otherPlayer(firstX);
  return mark === 'X' ? x : otherPlayer(x);
}

/** X always opens the round. */
export const nextMark = ({ squares }: Match): Mark =>
  squares.filter(Boolean).length % 2 === 0 ? 'X' : 'O';

/** The three winning squares, or an empty list. */
export const winningLine = ({ squares }: Match): number[] =>
  LINES.find(
    ([a, b, c]) =>
      squares[a] && squares[a] === squares[b] && squares[a] === squares[c]
  ) ?? [];

export function roundWinner(match: Match): Player | null {
  const mark = match.squares[winningLine(match)[0]];
  return mark ? playerWith(mark, match) : null;
}

export const isRoundOver = (match: Match) =>
  !!roundWinner(match) || match.squares.every(Boolean);

/** Draws don't count, so this takes as many rounds as it takes. */
export const matchWinner = ({ scores, bestOf }: Match): Player | null =>
  PLAYERS.find((player) => scores[player] >= winsNeeded(bestOf)) ?? null;

export function play(match: Match, square: number): Match {
  if (isRoundOver(match) || match.squares[square]) {
    return match;
  }

  const played = {
    ...match,
    squares: match.squares.map((value, i) =>
      i === square ? nextMark(match) : value
    ),
  };
  const winner = roundWinner(played);
  return winner
    ? {
        ...played,
        scores: { ...match.scores, [winner]: match.scores[winner] + 1 },
      }
    : played;
}

/** Clears the board; after a finished round it also moves on to the next one. */
export const newRound = (match: Match): Match => ({
  ...match,
  round: match.round + (isRoundOver(match) ? 1 : 0),
  squares: EMPTY_BOARD,
});

/** Reads a saved match. Null if there is none or it isn't usable. */
export function parseMatch(json: string | null): Match | null {
  try {
    const match = JSON.parse(json ?? 'null') as Match;
    const isCount = (n: number) => Number.isInteger(n) && n >= 0;
    const valid =
      MATCH_LENGTHS.includes(match.bestOf) &&
      PLAYERS.includes(match.firstX) &&
      isCount(match.round) &&
      PLAYERS.every(
        (player) =>
          typeof match.names[player] === 'string' &&
          isCount(match.scores[player])
      ) &&
      match.squares.length === 9 &&
      match.squares.every((square) => [null, 'X', 'O'].includes(square));
    return valid ? match : null;
  } catch {
    return null;
  }
}
