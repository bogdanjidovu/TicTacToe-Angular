import { Player } from '../match/match';
import {
  Area,
  FRAME_RATE,
  HALF_EDGE,
  Pose,
  Throw,
  throwDice,
} from './dice-physics';
import { DiceRenderer, DieColors } from './dice-renderer';
import {
  between,
  fromAxisAngle,
  mix,
  mixQuat,
  multiply,
  Quat,
  randomDirection,
  spin,
  Vec3,
} from './vector';

type Motion =
  | { kind: 'rest' }
  | { kind: 'hover'; home: Vec3; axis: Vec3; since: number }
  | { kind: 'throw'; die: number; result: Throw; since: number; done(): void }
  | { kind: 'hop'; from: Pose; since: number };

interface Die {
  pose: Pose;
  motion: Motion;
  colors: DieColors;
  /** Set while the colors are changing. */
  fade?: { from: DieColors; to: DieColors; since: number };
}

/** Far enough apart for the dice to turn without their corners touching. */
const HOVER_SPOTS: Record<Player, Vec3[]> = {
  1: [
    [-2.55, 1.9, 0.6],
    [-1, 1.9, 0.6],
  ],
  2: [
    [1, 1.9, 0.6],
    [2.55, 1.9, 0.6],
  ],
};
const HOP_SECONDS = 0.85;
const FADE_SECONDS = 0.7;

/** The top of the view, seen from the camera in dice-renderer.ts. */
const ceiling = (z: number) => 4.3 + 1.28 * z;

/** Each player's half of the table. */
const AREAS: Record<Player, Area> = {
  1: { minX: -3.75, maxX: -0.15, minZ: -1.8, maxZ: 1.4, ceiling },
  2: { minX: 0.15, maxX: 3.75, minZ: -1.8, maxZ: 1.4, ceiling },
};

/** Two dice for each player, and everything they do. */
export class DiceStage {
  private readonly renderer: DiceRenderer | null;
  private readonly resizes = new ResizeObserver(() => {
    this.renderer?.resize();
    this.wake();
  });
  private readonly dice: Die[];
  private request = 0;
  private time = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly reducedMotion: boolean
  ) {
    this.renderer = DiceRenderer.create(canvas);
    if (this.renderer) {
      this.renderer.shadowColor = this.color('--stage-shadow');
      this.renderer.tableColor = this.color('--surface');
    }

    const colors = { body: this.color('--die'), pips: this.color('--die-pips') };
    this.dice = [-2.7, -1.15, 1.15, 2.7].map((x) => ({
      pose: {
        position: [x, HALF_EDGE, between(-0.2, 0.5)],
        rotation: flatRotation(),
      },
      motion: { kind: 'rest' },
      colors,
    }));
    this.resizes.observe(canvas);
  }

  /** Picks up a player's dice, ready to throw. */
  lift(player: Player) {
    if (this.reducedMotion) {
      return;
    }

    const since = this.now();
    const spots = HOVER_SPOTS[player];
    // From left to right, so the dice don't cross on their way up.
    this.diceOf(player)
      .sort((a, b) => a.pose.position[0] - b.pose.position[0])
      .forEach((die, i) => {
        const axis = randomDirection();
        die.motion = { kind: 'hover', home: spots[i], axis, since };
      });
    this.wake();
  }

  /** Throws a player's dice; resolves with the numbers once they lie still. */
  roll(player: Player): Promise<number[]> {
    const dice = this.diceOf(player);
    const result = throwDice(
      dice.map(({ pose }) => pose),
      AREAS[player]
    );

    if (this.reducedMotion || !this.renderer) {
      dice.forEach((die, i) => {
        die.pose = result.frames[result.frames.length - 1][i];
      });
      this.wake();
      return Promise.resolve(result.values);
    }

    return new Promise((resolve) => {
      const since = this.now();
      dice.forEach((die, i) => {
        const done = () => i === 0 && resolve(result.values);
        die.motion = { kind: 'throw', die: i, result, since, done };
      });
      this.wake();
    });
  }

  /** Gives every die the color of the mark its owner will play. */
  celebrate(winner: Player) {
    const since = this.now();
    const pips = this.color('--on-accent');
    this.dice.forEach((die, i) => {
      const won = this.ownerOf(i) === winner;
      const body = this.color(won ? '--mark-x' : '--mark-o');
      die.fade = { from: die.colors, to: { body, pips }, since };
      if (won && !this.reducedMotion) {
        die.motion = { kind: 'hop', from: die.pose, since: since + (i % 2) * 0.09 };
      }
    });
    this.wake();
  }

  destroy() {
    cancelAnimationFrame(this.request);
    this.resizes.disconnect();
    this.renderer?.destroy();
  }

  private diceOf(player: Player) {
    return this.dice.filter((_, i) => this.ownerOf(i) === player);
  }

  private ownerOf(die: number): Player {
    return die < 2 ? 1 : 2;
  }

  private now() {
    return performance.now() / 1000;
  }

  private wake() {
    if (!this.request) {
      this.time = this.now();
      this.request = requestAnimationFrame(() => this.frame());
    }
  }

  private frame() {
    this.request = 0;
    const now = this.now();
    const elapsed = Math.min(now - this.time, 0.05);
    this.time = now;

    for (const die of this.dice) {
      this.move(die, now, elapsed);
      this.fade(die, now);
    }
    this.renderer?.draw(
      this.dice.map(({ pose }) => pose),
      this.dice.map(({ colors }) => colors)
    );

    if (this.dice.some(({ motion, fade }) => motion.kind !== 'rest' || fade)) {
      this.request = requestAnimationFrame(() => this.frame());
    }
  }

  private move(die: Die, now: number, elapsed: number) {
    const { motion } = die;

    if (motion.kind === 'hover') {
      const age = now - motion.since;
      const bob = 0.1 * Math.sin(age * 2.2 + motion.home[0]);
      const target: Vec3 = [motion.home[0], motion.home[1] + bob, motion.home[2]];
      const pull = 1 - Math.exp(-7 * elapsed);
      const speed = 1.3 * Math.min(1, age / 0.5);
      die.pose = {
        position: mix(die.pose.position, target, pull),
        rotation: spin(
          die.pose.rotation,
          [motion.axis[0] * speed, motion.axis[1] * speed, motion.axis[2] * speed],
          elapsed
        ),
      };
    }

    if (motion.kind === 'throw') {
      const { frames } = motion.result;
      const at = (now - motion.since) * FRAME_RATE;
      const index = Math.min(Math.floor(at), frames.length - 1);
      const from = frames[index][motion.die];
      const to = frames[Math.min(index + 1, frames.length - 1)][motion.die];
      die.pose = {
        position: mix(from.position, to.position, at - index),
        rotation: mixQuat(from.rotation, to.rotation, at - index),
      };
      if (index === frames.length - 1) {
        die.pose = from;
        die.motion = { kind: 'rest' };
        motion.done();
      }
    }

    if (motion.kind === 'hop') {
      const t = Math.min(Math.max((now - motion.since) / HOP_SECONDS, 0), 1);
      const turned = t * t * (3 - 2 * t) * 2 * Math.PI;
      const [x, y, z] = motion.from.position;
      die.pose = {
        position: [x, y + 1.5 * 4 * t * (1 - t), z],
        rotation: multiply(
          fromAxisAngle([0, 1, 0], turned),
          motion.from.rotation
        ),
      };
      if (t === 1) {
        die.pose = motion.from;
        die.motion = { kind: 'rest' };
      }
    }
  }

  private fade(die: Die, now: number) {
    if (!die.fade) {
      return;
    }

    const { from, to, since } = die.fade;
    const t = this.reducedMotion ? 1 : Math.min((now - since) / FADE_SECONDS, 1);
    die.colors = {
      body: mix(from.body, to.body, t),
      pips: mix(from.pips, to.pips, t),
    };
    if (t === 1) {
      die.fade = undefined;
    }
  }

  /** Reads one of the theme's colors, converted to linear light. */
  private color(variable: string): Vec3 {
    this.canvas.style.color = `var(${variable})`;
    const channels = getComputedStyle(this.canvas).color.match(/[\d.]+/g) ?? [];
    this.canvas.style.color = '';
    return [0, 1, 2].map((i) => (Number(channels[i]) / 255) ** 2.2) as Vec3;
  }
}

/** Lying flat, with each face equally likely to be up. */
function flatRotation(): Quat {
  const quarter = Math.PI / 2;
  const tips: [Vec3, number][] = [
    [[1, 0, 0], 0],
    [[1, 0, 0], quarter],
    [[1, 0, 0], 2 * quarter],
    [[1, 0, 0], 3 * quarter],
    [[0, 0, 1], quarter],
    [[0, 0, 1], 3 * quarter],
  ];
  return multiply(
    fromAxisAngle([0, 1, 0], between(0, 2 * Math.PI)),
    fromAxisAngle(...tips[Math.floor(Math.random() * tips.length)])
  );
}
