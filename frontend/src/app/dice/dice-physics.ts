import {
  add,
  between,
  conjugate,
  cross,
  dot,
  fromAxisAngle,
  length,
  mixQuat,
  multiply,
  normalize,
  Quat,
  randomDirection,
  rotate,
  scale,
  spin,
  subtract,
  Vec3,
} from './vector';

/**
 * Rigid-body simulation of dice thrown onto a table. A throw is simulated from
 * start to rest before it is shown, so the result is whatever the dice really
 * landed on, and playing it back is just stepping through the frames.
 *
 * Units: a die's edge is 1. The table is the plane y = 0.
 */
export interface Pose {
  position: Vec3;
  rotation: Quat;
}

export interface Throw {
  /** The pose of each die, FRAME_RATE times a second. */
  frames: Pose[][];
  /** The face each die landed on. */
  values: number[];
}

/** The part of the table the dice must stay on. */
export interface Area {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** How high dice may fly before they leave the view. Lower further back. */
  ceiling(z: number): number;
}

export const HALF_EDGE = 0.5;
export const CORNER_RADIUS = 0.13;
export const FRAME_RATE = 120;

const STEPS_PER_FRAME = 2;
const DT = 1 / (FRAME_RATE * STEPS_PER_FRAME);
const GRAVITY = 22;
const BOUNCE = 0.55;
const FRICTION = 0.38;
const INERTIA = 1 / 6; // of a solid cube with edge 1 and mass 1
const SOLVER_ROUNDS = 8;

const MIN_SECONDS = 1.9;
const MAX_SECONDS = 3.2;
/** Any closer, and dice that hit very hard are inside each other. */
const MIN_GAP = 0.92;
const SETTLE_SECONDS = 0.25;

const CORE = HALF_EDGE - CORNER_RADIUS;

/** Outward direction of each face on an unrotated die. Opposite faces sum to 7. */
const FACES: { value: number; normal: Vec3 }[] = [
  { value: 1, normal: [0, 1, 0] },
  { value: 2, normal: [0, 0, 1] },
  { value: 3, normal: [1, 0, 0] },
  { value: 4, normal: [-1, 0, 0] },
  { value: 5, normal: [0, 0, -1] },
  { value: 6, normal: [0, -1, 0] },
];

const SIGNS = [-1, 0, 1];

/** Spheres that make up a die's rounded corners (first 8) and edges. */
const SPHERES: Vec3[] = SIGNS.flatMap((x) =>
  SIGNS.flatMap((y) => SIGNS.map((z): Vec3 => [x, y, z]))
)
  .filter((p) => Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) >= 2)
  .sort((a, b) => dot(b, b) - dot(a, a))
  .map((p) => scale(p, CORE));
const CORNERS = SPHERES.slice(0, 8);

interface Body extends Pose {
  velocity: Vec3;
  angular: Vec3;
}

interface Contact {
  a: Body;
  /** The other die, or null for the table and the edges of the area. */
  b: Body | null;
  /** Contact point relative to the centre of each body. */
  ra: Vec3;
  rb: Vec3;
  /** Points from b towards a. */
  normal: Vec3;
  depth: number;
  /** Separating speed this contact should end up with. */
  target: number;
  pushed: number;
}

export function topFace({ rotation }: Pose) {
  return FACES.map(({ value, normal }) => ({
    value,
    up: rotate(rotation, normal),
  })).reduce((best, face) => (face.up[1] > best.up[1] ? face : best));
}

/** Simulates throwing the dice from where they are now. */
export function throwDice(start: Pose[], area: Area): Throw {
  // Some throws go wrong, say with a die left leaning on something. Throwing
  // again is still fair: that never depends on the numbers on the faces.
  const from = moveApart(start, area);
  for (;;) {
    const result = tryThrow(from, area);
    if (result) {
      return result;
    }
  }
}

function tryThrow(start: Pose[], area: Area): Throw | null {
  const bodies: Body[] = start.map((pose) => ({
    ...pose,
    // Up and away from the viewer, tumbling hard.
    velocity: [between(-2.5, 2.5), between(3.5, 6), between(-6, -2.5)],
    angular: scale(randomDirection(), between(20, 32)),
  }));
  const frames = [bodies.map(poseOf)];
  let still = 0;

  while (frames.length < MAX_SECONDS * FRAME_RATE) {
    for (let i = 0; i < STEPS_PER_FRAME; i++) {
      step(bodies, area);
    }
    frames.push(bodies.map(poseOf));
    if (
      smallestGap(bodies) < MIN_GAP ||
      bodies.some((body) => isTooHigh(body, area))
    ) {
      return null;
    }

    still = bodies.every(isStill) ? still + 1 : 0;
    if (still > 8) {
      // Not leaning on anything, and not stacked on the other die either.
      const flat = bodies.every(
        (body) =>
          topFace(body).up[1] > 0.999 && body.position[1] < HALF_EDGE + 0.05
      );
      return flat && frames.length > MIN_SECONDS * FRAME_RATE
        ? { frames: settle(frames), values: bodies.map((b) => topFace(b).value) }
        : null;
    }
  }

  return null;
}

/** Dice that start inside each other could never be thrown properly. */
function moveApart(dice: Pose[], { minX, maxX }: Area): Pose[] {
  if (smallestGap(dice) >= 1) {
    return dice;
  }

  const left = minX + 0.8;
  const space = (maxX - minX - 1.6) / (dice.length - 1);
  return dice.map(({ position: [, y, z], rotation }, i) => ({
    position: [left + i * space, y, z],
    rotation,
  }));
}

const isTooHigh = ({ position: [, y, z] }: Body, area: Area) =>
  y > area.ceiling(z);

const poseOf = ({ position, rotation }: Body): Pose => ({ position, rotation });

const isStill = ({ velocity, angular }: Body) =>
  length(velocity) < 0.12 && length(angular) < 0.2;

/** Between the centers of the two dice that are closest together. */
const smallestGap = (bodies: Pose[]) =>
  Math.min(
    ...bodies.flatMap((a, i) =>
      bodies
        .slice(i + 1)
        .map((b) => length(subtract(a.position, b.position)))
    )
  );

function step(bodies: Body[], area: Area) {
  for (const body of bodies) {
    body.velocity = add(body.velocity, [0, -GRAVITY * DT, 0]);
  }

  const contacts = findContacts(bodies, area);
  for (let i = 0; i < SOLVER_ROUNDS; i++) {
    contacts.forEach(solve);
  }

  for (const body of bodies) {
    body.position = add(body.position, scale(body.velocity, DT));
    body.rotation = spin(body.rotation, body.angular, DT);
  }
}

function findContacts(bodies: Body[], area: Area): Contact[] {
  const contacts: Contact[] = [];

  const touch = (
    a: Body,
    b: Body | null,
    point: Vec3,
    normal: Vec3,
    depth: number
  ) => {
    const ra = subtract(point, a.position);
    const rb = b ? subtract(point, b.position) : point;
    const contact = { a, b, ra, rb, normal, depth, target: 0, pushed: 0 };
    const approach = -dot(relativeVelocity(contact), normal);
    contact.target = Math.max(
      // Bounce off hard hits only, or resting dice would never stop jittering.
      approach > 0.8 ? approach * BOUNCE : 0,
      // Gently push overlapping bodies apart.
      (0.15 * Math.max(0, depth - 0.004)) / DT
    );
    contacts.push(contact);
  };

  for (const body of bodies) {
    for (const corner of CORNERS) {
      const center = add(body.position, rotate(body.rotation, corner));
      const planes: [Vec3, number][] = [
        [[0, 1, 0], center[1]],
        [[1, 0, 0], center[0] - area.minX],
        [[-1, 0, 0], area.maxX - center[0]],
        [[0, 0, 1], center[2] - area.minZ],
        [[0, 0, -1], area.maxZ - center[2]],
      ];
      for (const [normal, distance] of planes) {
        if (distance < CORNER_RADIUS) {
          touch(
            body,
            null,
            add(center, scale(normal, -CORNER_RADIUS)),
            normal,
            CORNER_RADIUS - distance
          );
        }
      }
    }
  }

  for (const a of bodies) {
    for (const b of bodies) {
      if (a === b || length(subtract(a.position, b.position)) > 1.8) {
        continue;
      }

      for (const sphere of SPHERES) {
        const center = add(a.position, rotate(a.rotation, sphere));
        const local = rotate(
          conjugate(b.rotation),
          subtract(center, b.position)
        );
        const nearest = local.map((v) =>
          Math.max(-CORE, Math.min(CORE, v))
        ) as Vec3;
        const gap = subtract(local, nearest);
        const distance = length(gap);
        if (distance > 0 && distance < 2 * CORNER_RADIUS) {
          const normal = rotate(b.rotation, normalize(gap));
          touch(
            a,
            b,
            add(center, scale(normal, -CORNER_RADIUS)),
            normal,
            2 * CORNER_RADIUS - distance
          );
        }
      }
    }
  }

  return contacts;
}

function relativeVelocity({ a, b, ra, rb }: Contact): Vec3 {
  const va = add(a.velocity, cross(a.angular, ra));
  return b ? subtract(va, add(b.velocity, cross(b.angular, rb))) : va;
}

/** How much the contact's speed changes per unit of push along `direction`. */
function response({ b, ra, rb }: Contact, direction: Vec3) {
  const one = (r: Vec3) => {
    const turn = cross(r, direction);
    return 1 + dot(turn, turn) / INERTIA;
  };
  return one(ra) + (b ? one(rb) : 0);
}

function push({ a, b, ra, rb }: Contact, impulse: Vec3) {
  a.velocity = add(a.velocity, impulse);
  a.angular = add(a.angular, scale(cross(ra, impulse), 1 / INERTIA));
  if (b) {
    b.velocity = subtract(b.velocity, impulse);
    b.angular = subtract(b.angular, scale(cross(rb, impulse), 1 / INERTIA));
  }
}

function solve(contact: Contact) {
  const { normal } = contact;
  const speed = dot(relativeVelocity(contact), normal);
  const wanted = (contact.target - speed) / response(contact, normal);
  const pushed = Math.max(0, contact.pushed + wanted);
  push(contact, scale(normal, pushed - contact.pushed));
  contact.pushed = pushed;

  const velocity = relativeVelocity(contact);
  const slide = subtract(velocity, scale(normal, dot(velocity, normal)));
  const slideSpeed = length(slide);
  if (slideSpeed > 1e-6) {
    const direction = scale(slide, 1 / slideSpeed);
    const grip = Math.min(
      slideSpeed / response(contact, direction),
      (FRICTION * contact.pushed) / SOLVER_ROUNDS
    );
    push(contact, scale(direction, -grip));
  }
}

/** Eases the last moments into a pose that lies perfectly flat on the table. */
function settle(frames: Pose[][]): Pose[][] {
  const flat = frames[frames.length - 1].map((pose): Pose => {
    const { up } = topFace(pose);
    const axis = cross(up, [0, 1, 0]);
    const tilt = Math.asin(Math.min(1, length(axis)));
    return {
      position: [pose.position[0], HALF_EDGE, pose.position[2]],
      rotation: multiply(fromAxisAngle(normalize(axis), tilt), pose.rotation),
    };
  });

  const count = SETTLE_SECONDS * FRAME_RATE;
  const from = frames.length - 1 - count;
  return frames.map((poses, i) => {
    const t = Math.max(0, (i - from) / count);
    const eased = t * t * (3 - 2 * t);
    return poses.map(({ position, rotation }, die) => ({
      position: position.map(
        (v, axis) => v + (flat[die].position[axis] - v) * eased
      ) as Vec3,
      rotation: mixQuat(rotation, flat[die].rotation, eased),
    }));
  });
}
