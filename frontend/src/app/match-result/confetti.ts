interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  flip: number;
  flipSpeed: number;
  isX: boolean;
}

const between = (min: number, max: number) =>
  min + Math.random() * (max - min);

/** Showers the canvas with X's and O's. Returns a function that stops it. */
export function throwConfetti(
  canvas: HTMLCanvasElement,
  colors: { x: string; o: string }
): () => void {
  const context = canvas.getContext('2d');
  if (!context) {
    return () => {};
  }

  const ratio = Math.min(devicePixelRatio, 2);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.lineCap = 'round';

  // Two bursts from the bottom corners, aimed up and inwards.
  const reach = Math.sqrt(2 * 900 * height);
  const pieces = Array.from({ length: 90 }, (_, i): Piece => {
    const fromLeft = i % 2 === 0;
    return {
      x: fromLeft ? 0 : width,
      y: height,
      vx: between(0.05, 0.75) * Math.min(width, 900) * (fromLeft ? 1 : -1),
      vy: -reach * between(0.65, 1.05),
      size: between(7, 14),
      angle: between(0, 6),
      spin: between(-5, 5),
      flip: between(0, 6),
      flipSpeed: between(3, 9),
      isX: i % 4 < 2,
    };
  });

  let request = 0;
  let last = performance.now();

  const draw = (now: number) => {
    const elapsed = Math.min((now - last) / 1000, 0.05);
    last = now;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    for (const piece of pieces) {
      const drag = Math.exp(-0.9 * elapsed);
      piece.vx *= drag;
      piece.vy = piece.vy * drag + 900 * elapsed;
      // Paper flutters down rather than dropping like a stone.
      piece.vy = Math.min(piece.vy, 260);
      piece.x += piece.vx * elapsed;
      piece.y += piece.vy * elapsed;
      piece.angle += piece.spin * elapsed;
      piece.flip += piece.flipSpeed * elapsed;

      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.angle);
      context.scale(1, Math.cos(piece.flip));
      context.lineWidth = piece.size * 0.55;
      context.strokeStyle = piece.isX ? colors.x : colors.o;
      context.beginPath();
      const s = piece.size;
      if (piece.isX) {
        context.moveTo(-s, -s);
        context.lineTo(s, s);
        context.moveTo(s, -s);
        context.lineTo(-s, s);
      } else {
        context.arc(0, 0, s, 0, 2 * Math.PI);
      }
      context.stroke();
      context.restore();
    }

    if (pieces.some((piece) => piece.vy < 0 || piece.y < height + 30)) {
      request = requestAnimationFrame(draw);
    }
  };
  request = requestAnimationFrame(draw);

  return () => {
    cancelAnimationFrame(request);
    context.clearRect(0, 0, canvas.width, canvas.height);
  };
}
