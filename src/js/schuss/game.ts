// The Schuss game (SchussView.vue): a skier seen from above going down a slope of trees, rocks, crevasses, slalom
// gates and cliffs, and a rare yeti. Drawn on a canvas in low-resolution "slope pixels" that CSS scales up. The view
// owns the texts, the screens and the best score; this module only plays
import {
  CLIFF_HEIGHT,
  makeCliff,
  makeCrevasse,
  makeSnowTile,
  makeSprites,
  type MaskedSprite,
  POLE_COLOUR,
  SHADOW_COLOUR,
  SKI_COLOUR,
  SKI_TIP_COLOUR,
  type Sprites,
  TRACK_COLOUR,
} from './sprites';

export type CrashKind = 'tree' | 'rock' | 'crevasse' | 'cliff' | 'gate' | 'yeti';

export interface SchussEvents {
  score(score: number): void;
  /** A gate passed (points > 0), a gate missed (points = 0) or the yeti coming; x and y in CSS pixels */
  popup(kind: 'gate' | 'missed' | 'yeti', x: number, y: number, points: number): void;
  /** The run ended; the game-over screen comes a second later, with gameOver */
  crash(kind: CrashKind): void;
  gameOver(score: number): void;
}

const PIXELS_PER_METRE = 8;
const START_SPEED = 48; // slope pixels per second
const MAX_SPEED = 135;
const SPEED_GAIN_PER_METRE = 0.045;
const SKIER_SCREEN_Y = 0.28; // fraction of the screen height

// steering: the direction steps towards the thumb, -2 (traverse left) .. 2 (traverse right)
const STEER_STEP_SECONDS = 0.09;
const THUMB_DEAD_ZONE = 4; // slope pixels: a thumb this close to the skier's x means straight
const THUMB_FULL_TURN = 12; // further than this: full traverse
// index = |direction|: speed kept downhill and sideways, ski angle from straight downhill (radians)
const DOWNHILL_SPEED_FACTOR = [1, 0.92, 0.75];
const SIDE_SPEED_FACTOR = [0, 0.5, 0.8];
const SKI_ANGLE = [0, 0.6, 1.25];

const TAP_MS = 180; // a shorter touch is a tap: jump
const JUMP_SECONDS = 0.5;
const JUMP_COOLDOWN_SECONDS = 0.4;

const GATE_GAP = 24;
const GATE_BONUS = 25; // times the number of gates passed in a row
// gates alternate this far left and right of the middle, in slope pixels and not in a share of the screen: the steering
// and the gate spacing are in slope pixels too, so a wider screen does not make the slalom harder or impassable
const SLALOM_OFFSET = 17.5;
const SLALOM_FROM_METRES = 60;
const CREVASSES_FROM_METRES = 100;
const CLIFFS_FROM_METRES = 200;
const CLIFF_CHANCE = 0.04; // per row
const DOUBLE_TREES_FROM_METRES = 250;
const YETI_FROM_METRES = 300;
const YETI_MEAN_SECONDS = 20;
const YETI_MAX_SIDE_SPEED = 30;
const GAME_OVER_DELAY_SECONDS = 1.1;

type Box = [x: number, y: number, width: number, height: number];

interface Obstacle {
  kind: 'tree' | 'rock' | 'crevasse' | 'cliff' | 'gate';
  x: number;
  y: number;
  width: number;
  sprite?: HTMLCanvasElement;
  /** Collision box relative to the top left corner */
  hitbox?: Box;
  /** Pixels that end the run (crevasses, cliffs) */
  masked?: MaskedSprite;
  gate?: { colour: string; checked: boolean; passed: boolean };
}

interface TrackPoint {
  x: number;
  y: number;
  inAir?: boolean;
}

const boxesOverlap = (a: Box, b: Box) =>
  a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];

function maskHits(obstacle: Obstacle, box: Box) {
  const { width, height, mask } = obstacle.masked!;
  for (let y = Math.floor(box[1]); y < box[1] + box[3]; y++) {
    for (let x = Math.floor(box[0]); x < box[0] + box[2]; x++) {
      const i = Math.floor(x - obstacle.x);
      const j = Math.floor(y - obstacle.y);
      if (i >= 0 && j >= 0 && i < width && j < height && mask[j * width + i]) {
        return true;
      }
    }
  }
  return false;
}

/** Centre of the next slalom gate, on the side given (-1 left, 1 right), with a little jitter */
export function slalomGateCentre(viewWidth: number, side: number, random: () => number): number {
  return viewWidth / 2 + side * SLALOM_OFFSET + (random() - 0.5) * 8;
}

export function createSchuss(canvas: HTMLCanvasElement, events: SchussEvents, random: () => number = Math.random) {
  const ctx = canvas.getContext('2d')!;
  const sprites: Sprites = makeSprites();
  const snowPattern = ctx.createPattern(makeSnowTile(random), 'repeat')!;
  const yetiWidth = sprites.yeti[0].width;
  const yetiHeight = sprites.yeti[0].height;

  let viewWidth = 100;
  let viewHeight = 200;
  let pixelScale = 4;

  let state: 'ready' | 'playing' | 'paused' | 'crashing' | 'over' = 'ready';
  let skier = { x: 0, y: 0 }; // world coordinates, y grows downhill, anchor between the feet
  let direction = 0;
  let steerTimer = 0;
  let speed = START_SPEED;
  let elapsed = 0;
  let obstacles: Obstacle[] = [];
  let leftTrack: TrackPoint[] = [];
  let rightTrack: TrackPoint[] = [];
  let cameraY = 0; // world y of the top of the screen
  let nextSpawnY = 0;
  let gatesLeftInSlalom = 0;
  let slalomSide = 1;
  let yeti: { x: number; y: number; vx: number; chasing: boolean } | null = null;
  let bonus = 0;
  let gatesInARow = 0;
  let score = 0;
  let crashTimer = 0;
  let crashKind: CrashKind | null = null;
  let jumpTimer = 0; // seconds left in the air; negative once landed

  const thumbs = new Map<number, { x: number; downAt: number }>(); // pointerId -> x in slope pixels
  const keys = { left: false, right: false };

  function fit() {
    // about 90 slope pixels across a phone in portrait
    const { clientWidth, clientHeight } = canvas.parentElement!;
    pixelScale = Math.max(2, Math.floor(Math.min(clientWidth / 90, clientHeight / 150)));
    viewWidth = Math.ceil(clientWidth / pixelScale);
    viewHeight = Math.ceil(clientHeight / pixelScale);
    canvas.width = viewWidth;
    canvas.height = viewHeight;
    canvas.style.width = `${viewWidth * pixelScale}px`;
    canvas.style.height = `${viewHeight * pixelScale}px`;
    ctx.imageSmoothingEnabled = false;
    if (state === 'ready') {
      reset();
    }
  }

  function reset() {
    skier = { x: viewWidth / 2, y: 0 };
    direction = 0;
    steerTimer = 1;
    speed = START_SPEED;
    elapsed = 0;
    obstacles = [];
    leftTrack = [];
    rightTrack = [];
    cameraY = -viewHeight * SKIER_SCREEN_Y;
    nextSpawnY = viewHeight * 0.45; // the first screen below the skier mostly clear
    gatesLeftInSlalom = 0;
    yeti = null;
    bonus = 0;
    gatesInARow = 0;
    score = 0;
    crashTimer = 0;
    crashKind = null;
    jumpTimer = 0;
    fillSlopeAhead();
  }

  // --- slope generation ---

  function overlapsExisting(x: number, y: number, width: number) {
    const margin = 6;
    return obstacles.some(
      (other) => Math.abs(other.y - y) < 22 && x < other.x + other.width + margin && x + width + margin > other.x
    );
  }

  /** At a random free x on row y; gives up after a few tries */
  function place(obstacle: Omit<Obstacle, 'x' | 'y'>, y: number) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = Math.round(random() * (viewWidth - obstacle.width));
      if (!overlapsExisting(x, y, obstacle.width)) {
        obstacles.push({ ...obstacle, x, y });
        return obstacle;
      }
    }
    return obstacle;
  }

  function tree(): Omit<Obstacle, 'x' | 'y'> {
    const big = random() < 0.6;
    const sprite = big ? sprites.tree : sprites.smallTree;
    // only the base counts: the skier passes "under" the upper branches
    return { kind: 'tree', sprite, width: sprite.width, hitbox: big ? [3, 9, 5, 4] : [2, 7, 5, 4] };
  }

  function rock(): Omit<Obstacle, 'x' | 'y'> {
    const big = random() < 0.5;
    const sprite = big ? sprites.rock : sprites.stone;
    return { kind: 'rock', sprite, width: sprite.width, hitbox: big ? [1, 0, 7, 5] : [0, 0, 5, 3] };
  }

  /** Trees along the edges: the skier cannot hug the side */
  function maybeEdgeTree(y: number) {
    if (random() < 0.4) {
      const edgeTree = tree();
      const x =
        random() < 0.5 ? -5 + Math.round(random() * 4) : viewWidth - edgeTree.width + 5 - Math.round(random() * 4);
      obstacles.push({ ...edgeTree, x, y });
    }
  }

  /** From one edge over 40 to 65 % of the slope, or from both edges with a couloir; always a way through */
  function addCliffBand(y: number) {
    const overhang = 4; // past the screen edge
    const addPart = (x: number, width: number, taperLeft: boolean, taperRight: boolean) => {
      if (width >= 8) {
        const masked = makeCliff(width, taperLeft, taperRight, random);
        obstacles.push({ kind: 'cliff', x, y, width, sprite: masked.sprite, masked });
      }
    };
    if (random() < 0.5) {
      const coverWidth = Math.round(viewWidth * (0.4 + random() * 0.25));
      if (random() < 0.5) {
        addPart(-overhang, coverWidth + overhang, false, true);
      } else {
        addPart(viewWidth - coverWidth, coverWidth + overhang, true, false);
      }
      return;
    }
    const gap = GATE_GAP + Math.round(random() * 10);
    const gapStart = Math.round(6 + random() * (viewWidth - gap - 12));
    addPart(-overhang, gapStart + overhang, false, true);
    addPart(gapStart + gap, viewWidth - gapStart - gap + overhang, true, false);
  }

  /** The next row of obstacles at nextSpawnY */
  function spawnRow() {
    // on a whole pixel of the slope, as the track points: all scroll in step with the camera. At fractional heights,
    // each one moved its pixel on a different frame, and neighbours bobbed up and down against each other
    const y = Math.round(nextSpawnY);
    const metres = y / PIXELS_PER_METRE;

    if (gatesLeftInSlalom > 0) {
      slalomSide = -slalomSide;
      const centre = slalomGateCentre(viewWidth, slalomSide, random);
      const colour = gatesLeftInSlalom % 2 ? '#d8312a' : '#2a5bd8';
      obstacles.push({
        kind: 'gate',
        x: Math.round(centre - GATE_GAP / 2),
        y,
        width: GATE_GAP + 2,
        gate: { colour, checked: false, passed: false },
      });
      gatesLeftInSlalom--;
      maybeEdgeTree(y);
      nextSpawnY += 42 + random() * 10;
      return;
    }
    if (metres > SLALOM_FROM_METRES && random() < 0.045) {
      gatesLeftInSlalom = 5 + Math.floor(random() * 4);
      slalomSide = random() < 0.5 ? 1 : -1;
      nextSpawnY += 34;
      return;
    }
    if (metres > CLIFFS_FROM_METRES && random() < CLIFF_CHANCE) {
      addCliffBand(y);
      nextSpawnY += CLIFF_HEIGHT + 24; // the passage is never blocked straight away
      return;
    }

    maybeEdgeTree(y);
    const crevasseChance = metres > CREVASSES_FROM_METRES ? 0.1 + Math.min(metres / 5000, 0.12) : 0;
    const roll = random();
    if (roll < crevasseChance) {
      // wider and wider, never more than 42 % of the slope
      const width = Math.floor(16 + random() * Math.min(viewWidth * 0.42 - 16, 6 + metres / 40));
      const masked = makeCrevasse(width, random);
      place({ kind: 'crevasse', width, sprite: masked.sprite, masked }, y);
    } else {
      place(roll < crevasseChance + 0.3 ? rock() : tree(), y);
      if (metres > DOUBLE_TREES_FROM_METRES && random() < 0.25) {
        place(tree(), y + 6);
      }
    }
    // rows get closer the further down
    nextSpawnY += Math.max(7, 26 - metres / 50) * (0.5 + random());
  }

  function fillSlopeAhead() {
    while (nextSpawnY < cameraY + viewHeight + 40) {
      spawnRow();
    }
  }

  // --- update ---

  function skiVectors(skiDirection: number) {
    const angle = SKI_ANGLE[Math.abs(skiDirection)] * Math.sign(skiDirection);
    const alongX = Math.sin(angle);
    const alongY = Math.cos(angle);
    return { alongX, alongY, acrossX: alongY, acrossY: -alongX };
  }

  const skierHitbox = (): Box => [skier.x - 2, skier.y - 2, 4, 3];

  /** -2 .. 2: arrow keys, else the latest thumb, the further from the skier the harder the turn */
  function steeringTarget() {
    const keyTarget = (keys.right ? 2 : 0) - (keys.left ? 2 : 0);
    if (keyTarget !== 0 || thumbs.size === 0) {
      return keyTarget;
    }
    const offset = [...thumbs.values()].pop()!.x - skier.x;
    if (Math.abs(offset) < THUMB_DEAD_ZONE) {
      return 0;
    }
    return Math.sign(offset) * (Math.abs(offset) < THUMB_FULL_TURN ? 1 : 2);
  }

  function recordTracks() {
    const { acrossX, acrossY } = skiVectors(direction);
    const left: TrackPoint = { x: Math.round(skier.x - acrossX * 1.5), y: Math.round(skier.y - acrossY * 1.5) };
    const right: TrackPoint = { x: Math.round(skier.x + acrossX * 1.5), y: Math.round(skier.y + acrossY * 1.5) };
    const last = leftTrack[leftTrack.length - 1];
    // in the air the points are kept but not drawn: the track breaks
    const inAir = jumpTimer > 0;
    if (inAir || !last || last.inAir || Math.abs(last.x - left.x) + Math.abs(last.y - left.y) >= 1) {
      leftTrack.push({ ...left, inAir });
      rightTrack.push({ ...right, inAir });
    }
    while (leftTrack.length && leftTrack[0].y < cameraY - 4) {
      leftTrack.shift();
      rightTrack.shift();
    }
  }

  function crash(kind: CrashKind) {
    state = 'crashing';
    crashTimer = 0;
    crashKind = kind;
    events.crash(kind);
  }

  /** True when the skier crashed */
  function checkGate(obstacle: Obstacle) {
    const gate = obstacle.gate!;
    for (const poleX of [obstacle.x, obstacle.x + GATE_GAP]) {
      if (boxesOverlap(skierHitbox(), [poleX - 1, obstacle.y + 5, 3, 3])) {
        crash('gate');
        return true;
      }
    }
    if (!gate.checked && skier.y > obstacle.y + 7) {
      gate.checked = true;
      gate.passed = skier.x > obstacle.x && skier.x < obstacle.x + GATE_GAP;
      if (gate.passed) {
        gatesInARow++;
        bonus += GATE_BONUS * gatesInARow;
        popup('gate', skier.x, skier.y - cameraY - 14, GATE_BONUS * gatesInARow);
      } else {
        gatesInARow = 0;
        popup('missed', obstacle.x + GATE_GAP / 2, obstacle.y - cameraY - 4, 0);
      }
    }
    return false;
  }

  /** True when the skier crashed */
  function checkCollisions() {
    const box = skierHitbox();
    for (const obstacle of obstacles) {
      if (obstacle.kind === 'gate') {
        if (checkGate(obstacle)) {
          return true;
        }
        continue;
      }
      const flyingOver = obstacle.kind === 'cliff' && jumpTimer > 0;
      const hits = obstacle.masked
        ? maskHits(obstacle, box)
        : boxesOverlap(box, [
            obstacle.x + obstacle.hitbox![0],
            obstacle.y + obstacle.hitbox![1],
            obstacle.hitbox![2],
            obstacle.hitbox![3],
          ]);
      if (!flyingOver && hits) {
        if (obstacle.kind === 'cliff') {
          skier.y = obstacle.y + CLIFF_HEIGHT - 2; // in a heap at the foot of the cliff
        }
        crash(obstacle.kind);
        return true;
      }
    }
    return false;
  }

  /** True when the yeti caught the skier */
  function moveYeti(dt: number, metres: number) {
    if (!yeti && metres > YETI_FROM_METRES && random() < dt / YETI_MEAN_SECONDS) {
      const fromLeft = random() < 0.5;
      yeti = { x: fromLeft ? -yetiWidth : viewWidth + 2, y: cameraY + viewHeight * 0.8, vx: 0, chasing: true };
      popup('yeti', fromLeft ? 16 : viewWidth - 16, viewHeight * 0.8, 0);
    }
    if (!yeti) {
      return false;
    }
    if (yeti.chasing) {
      const towardsSkier = (skier.x - (yeti.x + yetiWidth / 2)) * 1.3;
      yeti.vx = Math.max(-YETI_MAX_SIDE_SPEED, Math.min(YETI_MAX_SIDE_SPEED, towardsSkier));
      // once above the skier it gives up and walks on
      yeti.chasing = yeti.y + yetiHeight - 3 >= skier.y - 6;
    }
    yeti.x += yeti.vx * dt;
    yeti.y += speed * 0.55 * dt; // downhill slower than any skier: it comes up the screen
    if (boxesOverlap(skierHitbox(), [yeti.x + 3, yeti.y + 3, yetiWidth - 6, yetiHeight - 5])) {
      crash('yeti');
      return true;
    }
    if (yeti.y + yetiHeight < cameraY || yeti.y > cameraY + viewHeight + 60 || Math.abs(yeti.x - viewWidth / 2) > 90) {
      yeti = null;
    }
    return false;
  }

  function update(dt: number) {
    elapsed += dt;
    jumpTimer -= dt;
    const metres = Math.max(0, skier.y / PIXELS_PER_METRE);
    speed = Math.min(MAX_SPEED, START_SPEED + metres * SPEED_GAIN_PER_METRE);

    const target = steeringTarget();
    steerTimer += dt;
    if (direction !== target && steerTimer > STEER_STEP_SECONDS) {
      direction += Math.sign(target - direction);
      steerTimer = 0;
    }
    const turn = Math.abs(direction);
    skier.x = Math.max(
      3,
      Math.min(viewWidth - 3, skier.x + speed * SIDE_SPEED_FACTOR[turn] * Math.sign(direction) * dt)
    );
    skier.y += speed * DOWNHILL_SPEED_FACTOR[turn] * dt;
    cameraY = skier.y - viewHeight * SKIER_SCREEN_Y;

    recordTracks();
    fillSlopeAhead();
    obstacles = obstacles.filter((obstacle) => obstacle.y > cameraY - 30);
    if (checkCollisions() || moveYeti(dt, metres)) {
      return;
    }
    const newScore = Math.floor(metres) + bonus;
    if (newScore !== score) {
      score = newScore;
      events.score(score);
    }
  }

  function updateCrash(dt: number) {
    elapsed += dt;
    crashTimer += dt;
    // a little slide after a tree or rock; not into a crevasse or a yeti
    if (crashKind !== 'crevasse' && crashKind !== 'yeti') {
      skier.y += speed * 0.4 * Math.max(0, 1 - crashTimer * 2.5) * dt;
    }
    if (crashTimer > GAME_OVER_DELAY_SECONDS) {
      state = 'over';
      events.gameOver(score);
    }
  }

  // --- drawing ---

  /** Pixel line (Bresenham) in the current fillStyle */
  function pixelLine(x0: number, y0: number, x1: number, y1: number) {
    [x0, y0, x1, y1] = [x0, y0, x1, y1].map(Math.round);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    let error = dx + dy;
    for (let guard = 0; guard < 200; guard++) {
      ctx.fillRect(x0, y0, 1, 1);
      if (x0 === x1 && y0 === y1) {
        break;
      }
      if (2 * error >= dy) {
        error += dy;
        x0 += x0 < x1 ? 1 : -1;
      }
      if (2 * error <= dx) {
        error += dx;
        y0 += y0 < y1 ? 1 : -1;
      }
    }
  }

  function drawSkier() {
    const x = Math.round(skier.x);
    let y = Math.round(skier.y - cameraY);

    if (state === 'crashing' || state === 'over') {
      if (crashKind === 'crevasse' || (crashKind === 'yeti' && crashTimer > 0.12)) {
        return; // gone
      }
      ctx.fillStyle = SKI_COLOUR;
      pixelLine(x - 5, y - 4, x + 5, y + 3);
      pixelLine(x - 5, y + 3, x + 5, y - 4);
      ctx.drawImage(sprites.fallenSkier, x - 5, y - 3);
      if (crashTimer < 0.5) {
        ctx.fillStyle = '#ffffff';
        const radius = 2 + crashTimer * 14;
        for (let i = 0; i < 8; i++) {
          const angle = (i * Math.PI) / 4;
          ctx.fillRect(Math.round(x + Math.cos(angle) * radius), Math.round(y + Math.sin(angle) * radius * 0.6), 1, 1);
        }
      }
      return;
    }

    if (jumpTimer > 0) {
      ctx.fillStyle = SHADOW_COLOUR;
      ctx.fillRect(x - 3, y + 1, 7, 1);
      y -= Math.round(Math.sin((1 - jumpTimer / JUMP_SECONDS) * Math.PI) * 5);
    }
    const { alongX, alongY, acrossX, acrossY } = skiVectors(direction);
    for (const side of [-1, 1]) {
      const footX = x + acrossX * 1.5 * side;
      const footY = y + acrossY * 1.5 * side;
      ctx.fillStyle = SKI_COLOUR;
      pixelLine(footX - alongX * 4, footY - alongY * 4, footX + alongX * 5, footY + alongY * 5);
      ctx.fillStyle = SKI_TIP_COLOUR;
      ctx.fillRect(Math.round(footX + alongX * 6), Math.round(footY + alongY * 6), 1, 1);
    }
    ctx.drawImage(sprites.skier, x - 3, y - 7);
  }

  function drawObstacle(obstacle: Obstacle) {
    const x = Math.round(obstacle.x);
    const y = Math.round(obstacle.y - cameraY);
    if (!obstacle.gate) {
      ctx.drawImage(obstacle.sprite!, x, y);
      return;
    }
    const missed = obstacle.gate.checked && !obstacle.gate.passed;
    // flags point inwards, towards the gap
    for (const [poleX, inwards] of [
      [x, 1],
      [x + GATE_GAP, -1],
    ]) {
      ctx.fillStyle = SHADOW_COLOUR;
      ctx.fillRect(poleX, y + 8, 2, 1);
      ctx.fillStyle = POLE_COLOUR;
      ctx.fillRect(poleX, y, 1, 8);
      ctx.fillStyle = missed ? '#8e96a3' : obstacle.gate.colour;
      for (let row = 0; row < 3; row++) {
        ctx.fillRect(inwards > 0 ? poleX + 1 : poleX - (3 - row), y + row, 3 - row, 1);
      }
    }
  }

  function drawYeti() {
    const { x, y } = yeti!;
    const jump = crashKind === 'yeti' ? -Math.abs(Math.sin(crashTimer * 12)) * 4 : 0;
    ctx.fillStyle = SHADOW_COLOUR;
    ctx.fillRect(Math.round(x) + 2, Math.round(y - cameraY) + yetiHeight - 1, yetiWidth - 4, 1);
    ctx.drawImage(sprites.yeti[Math.floor(elapsed * 7) % 2], Math.round(x), Math.round(y - cameraY + jump));
  }

  function draw() {
    ctx.save();
    ctx.translate(0, -(((Math.round(cameraY) % 64) + 64) % 64));
    ctx.fillStyle = snowPattern;
    ctx.fillRect(0, 0, viewWidth, viewHeight + 64);
    ctx.restore();

    ctx.fillStyle = TRACK_COLOUR;
    for (const track of [leftTrack, rightTrack]) {
      for (let i = 1; i < track.length; i++) {
        if (!track[i].inAir && !track[i - 1].inAir) {
          pixelLine(track[i - 1].x, track[i - 1].y - cameraY, track[i].x, track[i].y - cameraY);
        }
      }
    }

    // back to front: what stands lower on the screen is in front; crevasses are flat, always behind; in the air the
    // skier is over the cliffs
    const drawables = obstacles.map((obstacle) => ({
      depth: obstacle.kind === 'crevasse' ? obstacle.y - 50 : obstacle.y + (obstacle.sprite?.height ?? 8),
      draw: () => drawObstacle(obstacle),
    }));
    drawables.push({ depth: skier.y + (jumpTimer > 0 ? CLIFF_HEIGHT + 2 : 1), draw: drawSkier });
    if (yeti) {
      drawables.push({ depth: yeti.y + yetiHeight - 2, draw: drawYeti });
    }
    drawables.sort((a, b) => a.depth - b.depth).forEach((drawable) => drawable.draw());
  }

  function popup(kind: 'gate' | 'missed' | 'yeti', x: number, y: number, points: number) {
    events.popup(kind, x * pixelScale, y * pixelScale, points);
  }

  // --- loop and input ---

  let lastFrameTime = performance.now();
  let frameRequest = 0;

  function frame(now: number) {
    // clamped: a slow frame or a tab switch never teleports the skier
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    if (state === 'playing') {
      update(dt);
    } else if (state === 'crashing') {
      updateCrash(dt);
    }
    draw();
    frameRequest = requestAnimationFrame(frame);
  }

  function jump() {
    if (state === 'playing' && jumpTimer <= -JUMP_COOLDOWN_SECONDS) {
      jumpTimer = JUMP_SECONDS;
    }
  }

  const onPointerDown = (event: PointerEvent) => {
    if (state === 'playing') {
      thumbs.set(event.pointerId, { x: event.offsetX / pixelScale, downAt: performance.now() });
      event.preventDefault();
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    const thumb = thumbs.get(event.pointerId);
    if (thumb) {
      thumb.x = event.offsetX / pixelScale;
    }
  };
  const onPointerUp = (event: PointerEvent) => {
    const thumb = thumbs.get(event.pointerId);
    if (thumb && performance.now() - thumb.downAt < TAP_MS) {
      jump();
    }
    thumbs.delete(event.pointerId);
  };
  const onPointerCancel = (event: PointerEvent) => thumbs.delete(event.pointerId);
  const onKey = (event: KeyboardEvent) => {
    const down = event.type === 'keydown';
    if (event.key === 'ArrowLeft') {
      keys.left = down;
    } else if (event.key === 'ArrowRight') {
      keys.right = down;
    } else if (event.key === ' ' && down && state === 'playing') {
      event.preventDefault();
      jump();
    }
  };
  const resizeObserver = new ResizeObserver(fit);

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
  resizeObserver.observe(canvas.parentElement!);
  fit();
  frameRequest = requestAnimationFrame(frame);

  return {
    start() {
      reset();
      thumbs.clear();
      state = 'playing';
    },
    pause() {
      if (state === 'playing') {
        state = 'paused';
        thumbs.clear();
        keys.left = keys.right = false;
      }
    },
    resume() {
      if (state === 'paused') {
        state = 'playing';
        lastFrameTime = performance.now();
      }
    },
    get state() {
      return state;
    },
    destroy() {
      cancelAnimationFrame(frameRequest);
      resizeObserver.disconnect();
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
    },
  };
}

export type Schuss = ReturnType<typeof createSchuss>;
