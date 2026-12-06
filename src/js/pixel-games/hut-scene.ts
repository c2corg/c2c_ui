// The picture over the hut games' chooser (GamesView.vue): rain on the hut, clouds on the range, smoke from the
// chimney. 96 x 100 canvas pixels that CSS scales up; still when the system asks for less motion
const WIDTH = 96;
const HEIGHT = 100;

/** The top of a range under a few peaks [x, y], at a column x */
function ridgeTop(x: number, peaks: [number, number][], slope: number) {
  return Math.round(Math.min(HEIGHT, ...peaks.map(([px, py]) => py + Math.abs(x - px) * slope)));
}

export function createHutScene(canvas: HTMLCanvasElement, random: () => number = Math.random) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const still = matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const drops = Array.from({ length: 46 }, () => ({
    x: random() * (WIDTH + 30),
    y: random() * HEIGHT,
    speed: 70 + random() * 40,
  }));
  let smoke: { x: number; y: number; age: number }[] = [];
  let time = 0;

  const rect = (x: number, y: number, width: number, height: number, colour: string) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, width, height);
  };

  function draw(dt: number) {
    time += dt;
    // a grey sky, darker up high
    rect(0, 0, WIDTH, 18, '#6f8399');
    rect(0, 18, WIDTH, 18, '#7d90a6');
    rect(0, 36, WIDTH, 30, '#8fa1b5');
    // the far range, snow on its summits
    for (let x = 0; x < WIDTH; x++) {
      const top = ridgeTop(
        x,
        [
          [18, 34],
          [50, 26],
          [84, 38],
        ],
        0.95
      );
      rect(x, top, 1, HEIGHT - top, '#7d93b2');
      rect(x, top, 1, Math.max(0, Math.min(7, 40 - top)), '#e9f0f7');
    }
    // a cloud band drifting across it
    const drift = (time * 2) % 40;
    ctx.fillStyle = 'rgb(214 224 234 / 75%)';
    for (let i = -1; i < 4; i++) {
      const x = Math.round(i * 40 + drift);
      ctx.fillRect(x, 44, 30, 4);
      ctx.fillRect(x + 5, 42, 18, 2);
      ctx.fillRect(x + 3, 48, 22, 2);
    }
    // the near range
    for (let x = 0; x < WIDTH; x++) {
      const top = ridgeTop(
        x,
        [
          [4, 58],
          [64, 54],
          [104, 62],
        ],
        0.62
      );
      rect(x, top, 1, HEIGHT - top, '#4a5f7d');
      rect(x, top, 1, Math.max(0, Math.min(3, 60 - top)), '#dbe6f1');
    }
    // the snow field
    rect(0, 78, WIDTH, HEIGHT - 78, '#f3f7fb');
    rect(0, 78, WIDTH, 1, '#dbe6f1');
    for (let i = 0; i < 18; i++) {
      rect((i * 37) % WIDTH, 82 + ((i * 13) % 16), 2, 1, '#e2ebf4');
    }
    // the hut: planks on a stone base, a roof under snow, lit windows, the door, the chimney
    rect(56, 66, 26, 14, '#6b4423');
    for (let x = 58; x < 82; x += 4) {
      rect(x, 66, 1, 14, '#5a381c');
    }
    rect(56, 77, 26, 3, '#8e96a3');
    rect(53, 61, 32, 5, '#3c3c46');
    rect(55, 59, 28, 2, '#3c3c46');
    rect(53, 60, 32, 1, '#ffffff');
    rect(56, 58, 26, 1, '#ffffff');
    rect(76, 52, 3, 7, '#454c59');
    rect(60, 69, 4, 4, '#ffcc2f');
    rect(72, 69, 4, 4, '#ffcc2f');
    rect(66, 70, 4, 7, '#2b1a0c');
    rect(55, 80, 28, 1, '#d3e0ee');
    // smoke
    if (dt && random() < dt * 3) {
      smoke.push({ x: 77, y: 50, age: 0 });
    }
    for (const puff of smoke) {
      puff.age += dt;
      puff.y -= dt * 6;
      puff.x -= dt * 3;
    }
    smoke = smoke.filter((puff) => puff.age < 3);
    for (const puff of smoke) {
      rect(Math.round(puff.x), Math.round(puff.y), 2, 2, `rgb(220 226 233 / ${Math.round(100 - puff.age * 33)}%)`);
    }
    // slanting rain
    ctx.fillStyle = '#c9d8ea';
    for (const drop of drops) {
      drop.y += drop.speed * dt;
      drop.x -= drop.speed * dt * 0.25;
      if (drop.y > HEIGHT) {
        drop.y = -3;
        drop.x = random() * (WIDTH + 30);
      }
      const x = Math.round(drop.x);
      const y = Math.round(drop.y);
      ctx.fillRect(x, y, 1, 2);
      ctx.fillRect(x - 1, y + 2, 1, 1);
    }
  }

  let last = performance.now();
  let request = 0;
  const frame = (now: number) => {
    draw(Math.min(0.05, (now - last) / 1000));
    last = now;
    request = requestAnimationFrame(frame);
  };

  draw(0);
  if (!still) {
    request = requestAnimationFrame(frame);
  }

  return {
    destroy: () => cancelAnimationFrame(request),
  };
}
