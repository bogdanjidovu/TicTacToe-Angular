import { Area, HALF_EDGE, Pose, throwDice, topFace } from './dice-physics';
import { fromAxisAngle, length, randomDirection, subtract } from './vector';

const area: Area = {
  minX: -3.75,
  maxX: -0.15,
  minZ: -1.8,
  maxZ: 1.4,
  ceiling: (z) => 4.3 + 1.28 * z,
};

const start = (): Pose[] =>
  [-2.55, -1].map((x) => ({
    position: [x, 1.9, 0.6],
    rotation: fromAxisAngle(randomDirection(), Math.random() * 2 * Math.PI),
  }));

describe('throwing dice', () => {
  const throws = Array.from({ length: 40 }, () => throwDice(start(), area));

  it('ends with the dice flat on the table, showing their value', () => {
    for (const { frames, values } of throws) {
      frames[frames.length - 1].forEach((pose, die) => {
        expect(pose.position[1]).toBeCloseTo(HALF_EDGE);
        expect(topFace(pose).up[1]).toBeCloseTo(1);
        expect(topFace(pose).value).toBe(values[die]);
      });
    }
  });

  it('never leaves the area or passes dice through each other', () => {
    for (const [a, b] of throws.flatMap(({ frames }) => frames)) {
      expect(length(subtract(a.position, b.position))).toBeGreaterThan(0.9);
      for (const { position: [x, , z] } of [a, b]) {
        expect(x > area.minX && x < area.maxX).toBe(true);
        expect(z > area.minZ && z < area.maxZ).toBe(true);
      }
    }
  });

  it('starts from where the dice were', () => {
    const from = start();
    throwDice(from, area).frames[0].forEach(({ position, rotation }, die) => {
      position.forEach((value, i) =>
        expect(value).toBeCloseTo(from[die].position[i])
      );
      rotation.forEach((value, i) =>
        expect(value).toBeCloseTo(from[die].rotation[i])
      );
    });
  });

  it.each([0.9, 0.6, 0.3, 0.05])('works from %f apart', (gap) => {
    for (let i = 0; i < 10; i++) {
      const [a, b] = start();
      b.position = [a.position[0] + gap, a.position[1], a.position[2]];
      const { frames } = throwDice([a, b], area);
      const [endA, endB] = frames[frames.length - 1];
      expect(
        length(subtract(endA.position, endB.position))
      ).toBeGreaterThan(0.9);
    }
  });
});
