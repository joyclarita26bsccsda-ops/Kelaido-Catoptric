const SIZE = 5;
const DIRECTIONS = {
  N: [0, -1],
  E: [1, 0],
  S: [0, 1],
  W: [-1, 0]
};
const OPPOSITE = { N: "S", E: "W", S: "N", W: "E" };
const ROTATE = { N: "E", E: "S", S: "W", W: "N" };
const PATH = [
  [1, 2], [1, 1], [2, 1], [3, 1], [3, 2]
];
const STAR_CELLS = new Set(["1,2", "2,1", "3,2"]);
const RECEIVER_CELLS = new Set(["1,1", "3,1", "1,3", "3,3", "2,2", "4,2"]);
const LEVEL_ONE_RECEIVERS = new Set(["4,2"]);
const BEAM_COLORS = ["#72d6d1", "#ffbf69", "#e3a1c5", "#a8df65", "#9d79ca"];

const board = document.querySelector("#board");
const context = board.getContext("2d");
const statusText = document.querySelector("#status");
const starCount = document.querySelector("#starCount");
const progressFill = document.querySelector("#progressFill");
const hintButton = document.querySelector("#hintButton");
const resetButton = document.querySelector("#resetButton");
const playAgainButton = document.querySelector("#playAgainButton");
const nextLevelButton = document.querySelector("#nextLevelButton");
const winOverlay = document.querySelector("#winOverlay");
const pauseButton = document.querySelector("#pauseButton");
const pauseOverlay = document.querySelector("#pauseOverlay");
const resumeButton = document.querySelector("#resumeButton");
const defeatOverlay = document.querySelector("#defeatOverlay");
const tryAgainButton = document.querySelector("#tryAgainButton");
const retryLevelButton = document.querySelector("#retryLevelButton");
const mirrorButtons = [...document.querySelectorAll("[data-mirror]")];
const levelButtons = [...document.querySelectorAll("[data-level]")];
const levelValue = document.querySelector("#levelValue");
const tideName = document.querySelector("#tideName");
const tideTimer = document.querySelector("#tideTimer");
const scoreValue = document.querySelector("#scoreValue");
const tideDirection = document.querySelector("#tideDirection");
const countdownValue = document.querySelector("#countdownValue");
const receiverTotal = document.querySelector("#receiverTotal");

let tiles = [];
let won = false;
let hintTile = null;
let hintUntil = 0;
let selectedTile = { x: 0, y: 0 };
let mirrorMode = "horizontal";
let dragState = null;
let tidePhase = "flood";
let tideSeconds = 12;
let tideTimerHandle = null;
let hazardTimerHandle = null;
let hazardPositions = [];
let axisOffset = { x: 0, y: 0 };
let simultaneousActivation = 0;
let score = 0;
let currentLevel = 1;
let unlockedLevel = 1;
let gameState = "playing";
let defeatSeconds = 90;
let defeatTimerHandle = null;
let easyHintCount = 0;
let visualFrame = 0;
let animationHandle = null;
let controlAnimation = null;
const CANVAS_SIZE = 480;
const TILE_SIZE = 78;
const GRID_OFFSET = (CANVAS_SIZE - SIZE * TILE_SIZE) / 2;

function resizeCanvas() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  board.width = CANVAS_SIZE * ratio;
  board.height = CANVAS_SIZE * ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  render();
}

function key(x, y) {
  return `${x},${y}`;
}

function createTiles() {
  tiles = Array.from({ length: SIZE * SIZE }, (_, index) => ({
    x: index % SIZE,
    y: Math.floor(index / SIZE),
    type: "corner",
    connections: ["N", "E"],
    solution: ["N", "E"],
    rotation: 0,
    source: false,
    target: false,
    energized: false
  }));

  tiles.forEach(tile => {
    tile.type = Math.random() > .45 ? "corner" : "straight";
    tile.connections = tile.type === "corner" ? ["N", "E"] : ["N", "S"];
    tile.solution = [...tile.connections];
  });

  const levelPath = currentLevel === 1
    ? [[1, 2], [2, 2], [3, 2], [4, 2]]
    : PATH;
  const pathTiles = levelPath.map(([x, y]) => tiles[y * SIZE + x]);
  pathTiles.forEach((tile, index) => {
    const activePath = levelPath;
    const previous = index === 0 ? [0, 2] : activePath[index - 1];
    const next = index === activePath.length - 1
      ? (currentLevel === 1 ? [4, 2] : [4, 2])
      : activePath[index + 1];
    tile.connections = [directionFrom(tile.x, tile.y, previous), directionFrom(tile.x, tile.y, next)].sort();
    tile.solution = [...tile.connections];
    tile.type = tile.connections.includes("N") && tile.connections.includes("S") ? "straight" : "corner";
  });

  const sourceCells = currentLevel === 1
    ? [tiles[2 * SIZE]]
    : [tiles[2 * SIZE], tiles[4 * SIZE], tiles[2 * SIZE + 4], tiles[4 * SIZE + 4]];
  sourceCells.forEach((source, index) => {
    source.source = true;
    source.sourceIndex = index;
    source.connections = currentLevel === 1 ? ["E"] : (index < 2 ? ["E"] : ["W"]);
    source.solution = [...source.connections];
    source.type = "source";
  });

  tiles.forEach(tile => {
    const receiverCells = currentLevel === 1 ? LEVEL_ONE_RECEIVERS : RECEIVER_CELLS;
    if (receiverCells.has(key(tile.x, tile.y))) {
      tile.target = true;
      tile.connections = currentLevel === 1 ? ["W"] : (tile.x === 1 ? ["E"] : ["W"]);
      tile.solution = [...tile.connections];
      tile.type = "target";
    }
  });

  tiles.forEach(tile => {
    if (tile.source || tile.target) {
      tile.rotation = 0;
    } else {
      tile.rotation = Math.floor(Math.random() * 4);
      tile.connections = rotateConnections(tile.solution, tile.rotation);
      tile.adaptive = (tile.x + tile.y) % 3 === 0;
    }
  });

  hazardPositions = currentLevel === 1
    ? []
    : [
      { x: 1, y: 0, phase: 0 },
      { x: 3, y: 4, phase: 1 }
    ];
  axisOffset = currentLevel === 1 ? { x: 0, y: 0 } : { x: 1, y: 0 };
}

function rotateDirection(direction, steps) {
  let result = direction;
  for (let i = 0; i < Math.abs(steps); i++) {
    result = steps > 0 ? ROTATE[result] : OPPOSITE[ROTATE[result]];
  }
  return result;
}

function directionFrom(x, y, [otherX, otherY]) {
  if (otherX < x) return "W";
  if (otherX > x) return "E";
  if (otherY < y) return "N";
  return "S";
}

function rotateConnections(connections, steps) {
  let result = [...connections];
  for (let i = 0; i < steps; i++) result = result.map(dir => ROTATE[dir]);
  return result;
}

function directionVector(direction) {
  return DIRECTIONS[direction] || [0, 0];
}

function reflectDirection(incoming, normal) {
  const [inX, inY] = directionVector(incoming);
  const [normalX, normalY] = directionVector(normal);
  const dot = inX * normalX + inY * normalY;
  return {
    x: inX - 2 * dot * normalX,
    y: inY - 2 * dot * normalY
  };
}

function reflectAcrossShard(incoming, outgoing, tile) {
  const incomingVector = directionVector(incoming);
  const outgoingVector = directionVector(outgoing);
  const normal = tile.type === "straight"
    ? { x: 0, y: incomingVector[1] === 0 ? 1 : 0 }
    : { x: incomingVector[1] === 0 ? 1 : 0, y: incomingVector[0] === 0 ? 1 : 0 };
  const reflected = reflectDirection(incoming, normal.x === 1 ? "E" : "N");
  const magnitude = Math.hypot(reflected.x, reflected.y);
  const dot = magnitude > 0
    ? (reflected.x * outgoingVector[0] + reflected.y * outgoingVector[1]) / magnitude
    : -1;
  return Math.abs(dot - 1) < 0.001;
}

function beamSegment(from, to) {
  return {
    start: { x: from.x + 0.5, y: from.y + 0.5 },
    end: { x: to.x + 0.5, y: to.y + 0.5 }
  };
}

function segmentIntersectsReceiver(segment, receiver) {
  const receiverCenter = { x: receiver.x + 0.5, y: receiver.y + 0.5 };
  const dx = segment.end.x - segment.start.x;
  const dy = segment.end.y - segment.start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return false;
  const projection = ((receiverCenter.x - segment.start.x) * dx +
    (receiverCenter.y - segment.start.y) * dy) / lengthSquared;
  const clamped = Math.max(0, Math.min(1, projection));
  const nearestX = segment.start.x + clamped * dx;
  const nearestY = segment.start.y + clamped * dy;
  const distance = Math.hypot(receiverCenter.x - nearestX, receiverCenter.y - nearestY);
  return distance <= 0.34;
}

function vectorDirection(x, y) {
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? "E" : "W";
  return y > 0 ? "S" : "N";
}

function reflectedExit(incoming, tile) {
  const normal = tile.type === "straight" ? "N" : "E";
  const reflected = reflectDirection(incoming, normal);
  const desired = vectorDirection(reflected.x, reflected.y);
  const candidates = tile.connections.filter(direction => direction !== incoming);
  const accurate = candidates.find(direction => reflectAcrossShard(incoming, direction, tile));
  if (accurate) return accurate;
  if (tile.connections.includes(desired)) return desired;
  return candidates[0] || desired;
}

function propagateLight() {
  tiles.forEach(tile => tile.energized = false);
  tiles.forEach(tile => tile.incomingDirection = null);
  tiles.forEach(tile => tile.beamColor = null);
  tiles.forEach(tile => tile.receivedBeam = 0);
  tiles.forEach(tile => tile.activatedOnTick = false);
  const reversing = tidePhase === "ebb";
  tiles.filter(tile => tile.source).forEach(source => {
    source.sourceActive = reversing ? source.x === SIZE - 1 : source.x === 0;
    source.connections = [source.sourceActive ? (reversing ? "W" : "E") : "E"];
  });
  const blocked = new Set(hazardPositions.map(hazard => key(hazard.x, hazard.y)));
  const queue = currentLevel === 1
    ? [{ x: 0, y: 2, entry: "E", beam: BEAM_COLORS[1] }]
    : [
      { x: reversing ? SIZE - 1 : 0, y: 2, entry: reversing ? "W" : "E", beam: BEAM_COLORS[1] },
      { x: reversing ? SIZE - 1 : 0, y: 4, entry: reversing ? "W" : "E", beam: BEAM_COLORS[2] }
    ];
  const seen = new Set();
  const reachedStars = new Set();
  let activeReceiverCount = 0;
  const receiverCollisions = new Map();

  while (queue.length) {
    const current = queue.shift();
    const tile = tiles[current.y * SIZE + current.x];
    const cellKey = `${key(current.x, current.y)}:${current.beam}`;
    if (seen.has(cellKey) || current.x < 0 || current.x >= SIZE || current.y < 0 || current.y >= SIZE) continue;
    seen.add(cellKey);
    if (blocked.has(key(current.x, current.y))) {
      tile.energized = false;
      continue;
    }

    if (tile.source && tile.sourceActive) {
      tile.energized = true;
      tile.beamColor = current.beam;
    } else if (tile.energized === false) {
      tile.energized = true;
      tile.beamColor = current.beam;
    }
    tile.beamColor = tile.beamColor || current.beam;
    tile.incomingDirection = current.entry;

    if (tile.target) {
      activeReceiverCount += 1;
      tile.activatedOnTick = true;
      receiverCollisions.set(key(tile.x, tile.y), current.beam);
      continue;
    }
    if (STAR_CELLS.has(cellKey)) reachedStars.add(cellKey);

    tile.connections.forEach(direction => {
      if (!tile.source && direction === current.entry) return;
      const exitDirection = tile.source ? direction : reflectedExit(current.entry, tile);
      if (exitDirection !== direction) return;
      const [dx, dy] = DIRECTIONS[direction];
      const nextX = current.x + dx;
      const nextY = current.y + dy;
      const nextTile = tiles[nextY * SIZE + nextX];
      if (!nextTile || !nextTile.connections.includes(OPPOSITE[direction])) return;
      const segment = beamSegment({ x: current.x, y: current.y }, { x: nextX, y: nextY });
      const receiverHit = tiles.find(candidate =>
        candidate.target && segmentIntersectsReceiver(segment, candidate)
      );
      if (receiverHit) {
        receiverHit.energized = true;
        receiverHit.activatedOnTick = true;
        receiverHit.incomingDirection = OPPOSITE[direction];
        receiverHit.beamColor = current.beam;
        receiverCollisions.set(key(receiverHit.x, receiverHit.y), current.beam);
      }
      const adaptiveDirection = tile.adaptive ? rotateDirection(direction, reversing ? -1 : 1) : direction;
      if (!tile.connections.includes(adaptiveDirection) || (!tile.source && adaptiveDirection === current.entry)) return;
      const [adaptiveDx, adaptiveDy] = DIRECTIONS[adaptiveDirection];
      const adaptiveX = current.x + adaptiveDx;
      const adaptiveY = current.y + adaptiveDy;
      const adaptiveNext = tiles[adaptiveY * SIZE + adaptiveX];
      if (!adaptiveNext || !adaptiveNext.connections.includes(OPPOSITE[adaptiveDirection])) return;
      queue.push({ x: adaptiveX, y: adaptiveY, entry: OPPOSITE[adaptiveDirection], beam: current.beam });
    });
  }

  simultaneousActivation = receiverCollisions.size;
  tiles.filter(tile => tile.target).forEach(receiver => {
    receiver.energized = receiverCollisions.has(key(receiver.x, receiver.y));
  });
  return reachedStars;
}

function render() {
  context.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
  drawRoseWindow();
  tiles.forEach(drawTile);
  drawHazards();
  drawMirrorShard();
}

function drawMirrorShard() {
  const partners = mirrorPartners(selectedTile.x, selectedTile.y);
  if (partners.length < 2) return;
  context.save();
  context.strokeStyle = "rgba(245,216,139,.24)";
  context.setLineDash([4, 5]);
  context.lineWidth = 1;
  partners.forEach(partner => {
    const x = GRID_OFFSET + partner.x * TILE_SIZE + TILE_SIZE / 2;
    const y = GRID_OFFSET + partner.y * TILE_SIZE + TILE_SIZE / 2;
    context.beginPath();
    context.arc(x, y, 38, 0, Math.PI * 2);
    context.stroke();
  });
  context.restore();

}

function drawHazards() {
  hazardPositions.forEach(hazard => {
    const x = GRID_OFFSET + hazard.x * TILE_SIZE + TILE_SIZE / 2;
    const y = GRID_OFFSET + hazard.y * TILE_SIZE + TILE_SIZE / 2;
    context.save();
    context.translate(x, y);
    context.rotate(performance.now() / 420 + hazard.phase);
    context.fillStyle = "rgba(255,111,145,.18)";
    context.strokeStyle = "#ff6f91";
    context.shadowColor = "#ff6f91";
    context.shadowBlur = 14;
    context.beginPath();
    context.moveTo(0, -28);
    context.lineTo(24, 22);
    context.lineTo(-24, 22);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  });
}

function drawRoseWindow() {
  const center = CANVAS_SIZE / 2;
  const shimmer = (Math.sin(performance.now() / 950) + 1) / 2;
  context.save();
  context.translate(center, center);

  const glow = context.createRadialGradient(0, 0, 40, 0, 0, 220);
  glow.addColorStop(0, "rgba(245,216,139,.12)");
  glow.addColorStop(.55, "rgba(157,121,202,.07)");
  glow.addColorStop(1, "rgba(8,5,16,0)");
  context.fillStyle = glow;
  context.beginPath();
  context.arc(0, 0, 230, 0, Math.PI * 2);
  context.fill();

  for (let i = 0; i < 8; i++) {
    context.save();
    context.rotate(i * Math.PI / 4);
    context.strokeStyle = "rgba(245,216,139,.22)";
    context.fillStyle = i % 2 ? "rgba(114,214,209,.035)" : "rgba(227,161,197,.045)";
    context.beginPath();
    context.moveTo(0, 0);
    context.quadraticCurveTo(70, -45, 0, -205);
    context.quadraticCurveTo(-70, -45, 0, 0);
    context.fill();
    context.stroke();
    context.restore();

    context.save();
    context.translate(center + axisOffset.x * 12, center + axisOffset.y * 12);
    context.setLineDash([3, 8]);
    context.strokeStyle = "rgba(227,161,197,.22)";
    context.beginPath();
    context.moveTo(-200, 0);
    context.lineTo(200, 0);
    context.moveTo(0, -200);
    context.lineTo(0, 200);
    context.stroke();
    context.restore();
  }

  context.save();
  context.rotate(performance.now() / 14000);
  BEAM_COLORS.forEach((color, index) => {
    context.save();
    context.rotate(index * Math.PI / 2.5);
    context.strokeStyle = color;
    context.globalAlpha = .035 + shimmer * .045;
    context.lineWidth = 18;
    context.shadowColor = color;
    context.shadowBlur = 24;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(0, -218);
    context.stroke();
    context.restore();
  });
  context.restore();

  context.strokeStyle = "rgba(245,216,139,.24)";
  context.lineWidth = 1;
  [72, 152, 218].forEach(radius => {
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.stroke();
  });
  context.restore();
}

function drawTile(tile) {
  const x = GRID_OFFSET + tile.x * TILE_SIZE;
  const y = GRID_OFFSET + tile.y * TILE_SIZE;
  const inset = 4;
  const size = TILE_SIZE - inset * 2;
  const active = tile.energized;
  const hintActive = hintTile === tile && performance.now() < hintUntil;
  const receiverActive = tile.target && tile.energized;

  context.save();
  context.translate(x + inset + size / 2, y + inset + size / 2);
  context.rotate(Math.PI / 4);

  const gradient = context.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  gradient.addColorStop(0, active ? "rgba(114,214,209,.38)" : "rgba(124,81,155,.42)");
  gradient.addColorStop(1, active ? "rgba(57,31,82,.82)" : "rgba(33,27,62,.72)");
  context.fillStyle = gradient;
  context.strokeStyle = active ? "#72d6d1" : hintActive ? "#f5d88b" : "rgba(255,255,255,.18)";
  context.lineWidth = active || hintActive ? 2 : 1;
  context.shadowColor = active ? "#72d6d1" : hintActive ? "#f5d88b" : "transparent";
  context.shadowBlur = active || hintActive ? 14 : 0;
  context.beginPath();
  context.rect(-size / 2, -size / 2, size, size);
  context.fill();
  context.stroke();
  context.shadowBlur = 0;

  context.rotate(-Math.PI / 4);
  context.strokeStyle = active ? "rgba(154,244,236,.45)" : "rgba(245,216,139,.13)";
  context.beginPath();
  context.moveTo(-size * .38, 0);
  context.lineTo(size * .38, 0);
  context.moveTo(0, -size * .38);
  context.lineTo(0, size * .38);
  context.stroke();
  context.restore();

  if (tile.target) {
    const pulse = 14 + (Math.sin(performance.now() / 260 + tile.x) + 1) * 5;
    context.save();
    context.translate(x + TILE_SIZE / 2, y + TILE_SIZE / 2);

    if (tile.target) {
      context.beginPath();
      context.moveTo(0, -30);
      context.lineTo(30, 0);
      context.lineTo(0, 30);
      context.lineTo(-30, 0);
      context.closePath();
      context.fillStyle = tile.energized ? "rgba(255,244,168,.18)" : "rgba(244,166,202,.12)";
      context.strokeStyle = tile.energized ? "#fff4a8" : "#f4a6ca";
      context.lineWidth = tile.energized ? 3 : 2;
      context.shadowColor = tile.energized ? "#ffbf69" : "#f4a6ca";
      context.shadowBlur = tile.energized ? 18 : 8;
      context.fill();
      context.stroke();
      context.shadowBlur = 0;
    }
    context.beginPath();
    context.arc(0, 0, pulse, 0, Math.PI * 2);
    context.strokeStyle = tile.energized ? "#fff4a8" : "rgba(244,166,202,.32)";
    context.lineWidth = tile.energized ? 3 : 1;
    context.shadowColor = tile.energized ? "#ffbf69" : "#f4a6ca";
    context.shadowBlur = tile.energized ? 22 : 8;
    context.stroke();
    context.restore();
  }

  context.save();
  context.translate(x + TILE_SIZE / 2, y + TILE_SIZE / 2);

  if (tile.adaptive) {
    context.strokeStyle = tidePhase === "flood" ? "rgba(114,214,209,.65)" : "rgba(227,161,197,.65)";
    context.lineWidth = 1;
    context.beginPath();
    context.arc(0, 0, 27, 0, Math.PI * 2);
    context.stroke();
  }

  if (selectedTile.x === tile.x && selectedTile.y === tile.y) {
    context.strokeStyle = "rgba(245,216,139,.55)";
    context.lineWidth = 1;
    context.beginPath();
    context.arc(0, 0, 34, 0, Math.PI * 2);
    context.stroke();
  }

  if (tile.source && tile.sourceActive) {
    drawSymbol("☀", tile.beamColor || "#ffbf69", 31);
  } else if (tile.source) {
    drawSymbol("☼", "rgba(255,191,105,.28)", 27);
  } else if (tile.target) {
    drawSymbol(receiverActive ? "✦" : "◇", receiverActive ? "#fff4a8" : "#f4a6ca", 31);
    if (tile.energized && tile.incomingDirection) {
      const [dx, dy] = DIRECTIONS[tile.incomingDirection];
      context.save();
      context.strokeStyle = "#ffbf69";
      context.shadowColor = "#ffbf69";
      context.shadowBlur = 16;
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(-dx * 31, -dy * 31);
      context.lineTo(0, 0);
      context.stroke();
      context.restore();
    }

  } else {
    context.rotate(animateRotation(tile) * Math.PI / 2);
    if (active) {
      drawSunlightBeams(tile);
    } else {
      context.strokeStyle = "#c5aedf";
      context.shadowColor = "#9d79ca";
      context.shadowBlur = 3;
      context.lineWidth = 3;
      context.beginPath();
      tile.connections.forEach(direction => {
        const [dx, dy] = DIRECTIONS[direction];
        context.moveTo(0, 0);
        context.lineTo(dx * 31, dy * 31);
      });
      context.stroke();
      context.shadowBlur = 0;
    }
    context.beginPath();
    context.arc(0, 0, active ? 9 : 7, 0, Math.PI * 2);
    context.fillStyle = active ? "#efffff" : "#d8caf0";
    context.fill();
  }

  if (STAR_CELLS.has(key(tile.x, tile.y))) {
    context.fillStyle = "#f5d88b";
    context.shadowColor = "#f5d88b";
    context.shadowBlur = 12;
    context.font = "18px Cinzel, serif";
    context.textAlign = "right";
    context.fillText("★", 31, -22);
  }
  if (STAR_CELLS.has(key(tile.x, tile.y))) {
    context.beginPath();
    context.strokeStyle = tile.energized ? "#ffbf69" : "rgba(255,191,105,.45)";
    context.lineWidth = tile.energized ? 3 : 1;
    context.shadowColor = "#ffbf69";
    context.shadowBlur = tile.energized ? 12 : 3;
    context.moveTo(-22, 22);
    context.lineTo(0, 34);
    context.lineTo(22, 22);
    context.lineTo(0, 10);
    context.closePath();
    context.stroke();
    context.shadowBlur = 0;
  }
  context.restore();
}

function drawSunlightBeams(tile) {
  const color = BEAM_COLORS[(tile.x * 3 + tile.y * 2) % BEAM_COLORS.length];
  const shimmer = 0.72 + (Math.sin(performance.now() / 180 + tile.x * 0.7) + 1) * 0.14;
  if (tile.incomingDirection) {
    const [dx, dy] = DIRECTIONS[tile.incomingDirection];
    context.save();
    context.strokeStyle = color;
    context.shadowColor = color;
    context.shadowBlur = 14;
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(-dx * 31, -dy * 31);
    context.lineTo(0, 0);
    context.stroke();
    context.restore();
  }
  tile.connections.forEach((direction, index) => {
    if (!tile.source && direction === tile.incomingDirection) return;
    const outgoing = tile.source ? direction : reflectedExit(tile.incomingDirection, tile);
    if (direction !== outgoing) return;
    const [dx, dy] = DIRECTIONS[direction];
    const offset = (index - (tile.connections.length - 1) / 2) * 3;
    context.save();
    context.translate(-dy * offset, dx * offset);
    context.strokeStyle = BEAM_COLORS[(index + tile.x + tile.y) % BEAM_COLORS.length];
    context.shadowColor = color;
    context.shadowBlur = 13;
    context.lineWidth = (index === 0 ? 5 : 3) * shimmer;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(dx * 31, dy * 31);
    context.stroke();
    context.restore();
  });

  if (tile.incomingDirection && tile.type === "corner") {
    const incoming = directionVector(tile.incomingDirection);
    const normal = directionVector("E");
    const reflected = reflectDirection(tile.incomingDirection, "E");
    context.save();
    context.strokeStyle = "rgba(255,191,105,.48)";
    context.setLineDash([3, 4]);
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(incoming[0] * 18, incoming[1] * 18);
    context.lineTo(normal[0] * 18, normal[1] * 18);
    context.lineTo(reflected.x * 30, reflected.y * 30);
    context.stroke();
    context.restore();
  }

  context.beginPath();
  context.arc(0, 0, 11, 0, Math.PI * 2);
  context.fillStyle = "#fff7ca";
  context.shadowColor = color;
  context.shadowBlur = 18;
  context.globalAlpha = shimmer;
  context.fill();
  context.globalAlpha = 1;
  context.shadowBlur = 0;
}

function animateVisualEffects() {
  visualFrame = requestAnimationFrame(animateVisualEffects);
  render();
}

function stopAnimationLoops() {
  cancelAnimationFrame(animationHandle);
  clearInterval(tideTimerHandle);
  clearInterval(hazardTimerHandle);
  clearInterval(defeatTimerHandle);
}

function drawSymbol(symbol, color, size) {
  context.fillStyle = color;
  context.shadowColor = color;
  context.shadowBlur = 16;
  context.font = `${size}px Cinzel, serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(symbol, 0, 0);
}

function startTideCycle() {
  clearInterval(tideTimerHandle);
  tideTimerHandle = setInterval(() => {
    if (gameState !== "playing") return;
    if (currentLevel === 1) {
      tideSeconds = 12;
      tideName.textContent = "Steady tide";
      tideTimer.textContent = "∞";
      countdownValue.textContent = "∞";
      return;
    }
    tideSeconds -= 1;
    if (tideSeconds <= 0) {
      tidePhase = tidePhase === "flood" ? "ebb" : "flood";
      tideSeconds = 12;
      tiles.filter(tile => tile.adaptive).forEach(tile => {
        tile.rotation = (tile.rotation + (tidePhase === "flood" ? 1 : 3)) % 4;
        tile.connections = rotateConnections(tile.solution, tile.rotation);
      });
      statusText.textContent = `${tidePhase === "flood" ? "Flood" : "Ebb"} tide reverses the sunlight current.`;
    }
    tideName.textContent = `${tidePhase === "flood" ? "Flood" : "Ebb"} tide`;
    tideTimer.textContent = `${tideSeconds}s`;
    countdownValue.textContent = `${tideSeconds}s`;
    update();
  }, 1000);
}

function setGameState(state) {
  gameState = state;
  pauseOverlay.hidden = state !== "paused";
  winOverlay.hidden = state !== "victory";
  defeatOverlay.hidden = state !== "defeat";
  pauseButton.textContent = state === "paused" ? "Resume" : "Pause";
  board.classList.toggle("paused", state !== "playing");
  if (state === "victory") clearInterval(defeatTimerHandle);
  if (state === "defeat") clearInterval(defeatTimerHandle);
}

function selectLevel(level) {
  if (level > unlockedLevel) {
    statusText.textContent = `Level ${level} is locked. Complete the previous level first.`;
    return;
  }
  currentLevel = level;
  levelValue.textContent = `${currentLevel} / 5`;
  levelButtons.forEach(button => {
    if (Number(button.dataset.level) === currentLevel) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  statusText.textContent = `Level ${currentLevel} ready.`;
  updateLevelAvailability();
  startGame();
}

function updateLevelAvailability() {
  levelButtons.forEach(button => {
    const level = Number(button.dataset.level);
    button.disabled = level > unlockedLevel;
  });
}

function startDefeatTimer() {
  clearInterval(defeatTimerHandle);
  defeatSeconds = 90;
  defeatTimerHandle = setInterval(() => {
    if (gameState !== "playing") return;
    defeatSeconds -= 1;
    if (defeatSeconds <= 0) setGameState("defeat");
  }, 1000);
}

function update() {
  const stars = propagateLight();
  render();

  const receivers = tiles.filter(tile => tile.target);
  const count = receivers.filter(tile => tile.energized).length;
  starCount.textContent = count;
  receiverTotal.textContent = receivers.length;
  progressFill.style.width = `${(count / receivers.length) * 100}%`;
  score = Math.max(score, count * 100);
  scoreValue.textContent = score.toLocaleString();
  tideDirection.textContent = currentLevel === 1
    ? "→ Steady"
    : (tidePhase === "flood" ? "↑ Flood" : "↓ Ebb");
  countdownValue.textContent = `${tideSeconds}s`;

  const allReceiversLit = receivers.length > 0 &&
    receivers.every(tile => tile.energized) &&
    simultaneousActivation === receivers.length;
  if (allReceiversLit && !won) {
    won = true;
    if (currentLevel < unlockedLevel) unlockedLevel = currentLevel + 1;
    unlockedLevel = Math.max(unlockedLevel, Math.min(5, currentLevel + 1));
    updateLevelAvailability();
    statusText.textContent = "Every receiver ignites together. The Final Prism is restored!";
    setGameState("victory");
  } else if (count === 3) {
    statusText.textContent = "All seals are awake. Complete the final path!";
  } else if (receivers.some(tile => tile.energized)) {
    const lit = receivers.filter(tile => tile.energized && tile.activatedOnTick).length;
    statusText.textContent = `Good! ${lit}/${receivers.length} receivers glowing. Keep following the colored beams.`;
  } else if (count > 0) {
    statusText.textContent = "A star seal responds to the moonbeam.";
  } else {
    statusText.textContent = currentLevel === 1
      ? "Click the first shard beside the ☀ source."
      : "Click a shard beside the glowing beam to turn it.";
  }
}

function mirrorPartners(x, y) {
  const candidates = [{ x, y }];
  const shiftedX = Math.max(0, Math.min(SIZE - 1, SIZE - 1 - x + axisOffset.x));
  const shiftedY = Math.max(0, Math.min(SIZE - 1, SIZE - 1 - y + axisOffset.y));
  if (mirrorMode === "horizontal") candidates.push({ x: shiftedX, y });
  if (mirrorMode === "vertical") candidates.push({ x, y: shiftedY });
  if (mirrorMode === "diagonal") {
    candidates.push({ x: shiftedX, y });
    candidates.push({ x, y: shiftedY });
    candidates.push({ x: shiftedX, y: shiftedY });
  }
  return candidates.filter((item, index) =>
    candidates.findIndex(other => other.x === item.x && other.y === item.y) === index
  );
}

function rotateTile(tile) {
  if (won || gameState !== "playing") return;
  if (hazardPositions.some(hazard => hazard.x === tile.x && hazard.y === tile.y)) {
    statusText.textContent = "A moving hazard blocks that shard.";
    return;
  }
  const partners = mirrorPartners(tile.x, tile.y);
  controlAnimation = { tile, start: performance.now() };
  partners.forEach(partner => {
    const shard = tiles[partner.y * SIZE + partner.x];
    if (shard.source || shard.target) return;
    const reflected = partner.x !== tile.x && partner.y !== tile.y;
    const direction = mirrorMode === "diagonal" && reflected ? 1 : partner.x === tile.x && partner.y === tile.y ? 1 : -1;
    shard.rotation = (shard.rotation + direction + 4) % 4;
    shard.connections = rotateConnections(shard.solution, shard.rotation);
  });
  update();
}

function animateRotation(tile) {
  if (!controlAnimation || controlAnimation.tile !== tile) return tile.rotation;
  const progress = Math.min(1, (performance.now() - controlAnimation.start) / 220);
  if (progress === 1) controlAnimation = null;
  return tile.rotation - 1 + progress;
}

function revealHint() {
  if (won || gameState !== "playing") return;
  const incorrect = tiles.filter(tile => !tile.source && !tile.target && tile.rotation !== 0);
  if (!incorrect.length) {
    statusText.textContent = "Every pane is already aligned.";
    return;
  }
  const activeCandidates = incorrect.filter(tile => tile.energized);
  const tutorialTile = currentLevel === 1
    ? tiles.find(tile => tile.x === 2 && tile.y === 2)
    : null;
  const tile = tutorialTile || activeCandidates[0] || incorrect[Math.floor(Math.random() * incorrect.length)];
  const partners = mirrorPartners(tile.x, tile.y);
  partners.forEach(partner => {
    const shard = tiles[partner.y * SIZE + partner.x];
    if (shard.source || shard.target) return;
    shard.rotation = 0;
    shard.connections = [...shard.solution];
  });
  hintTile = tile;
  hintUntil = performance.now() + 2200;
  update();
  easyHintCount += 1;
  statusText.textContent = `Helpful move ${easyHintCount}: the highlighted shard is aligned.`;
}

function makeCurrentPuzzleEasier() {
  if (currentLevel === 1) {
    tiles.forEach(tile => {
      if (!tile.source && !tile.target && tile.x <= 3 && tile.y === 2) {
        tile.rotation = tile.x === 2 ? 1 : 0;
        tile.connections = rotateConnections(tile.solution, tile.rotation);
        tile.adaptive = false;
      }
    });
    return;
  }
  tiles.forEach(tile => {
    if (!tile.source && !tile.target && tile.adaptive) {
      tile.rotation = tile.solution.includes("E") && tile.solution.includes("S") ? 1 : 0;
      tile.connections = rotateConnections(tile.solution, tile.rotation);
    }
  });
}

function boardCoordinates(event) {
  const rect = board.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * CANVAS_SIZE / rect.width,
    y: (event.clientY - rect.top) * CANVAS_SIZE / rect.height
  };
}

function tileAtPoint(point) {
  const x = Math.floor((point.x - GRID_OFFSET) / TILE_SIZE);
  const y = Math.floor((point.y - GRID_OFFSET) / TILE_SIZE);
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return null;
  return tiles[y * SIZE + x];
}

function repositionShard(dx, dy) {
  const tile = tiles[selectedTile.y * SIZE + selectedTile.x];
  if (tile.source || tile.target) return;

  const nextX = Math.max(0, Math.min(SIZE - 1, tile.x + dx));
  const nextY = Math.max(0, Math.min(SIZE - 1, tile.y + dy));
  const destination = tiles[nextY * SIZE + nextX];
  if (destination.source || destination.target) {
    statusText.textContent = "The moon source and crystal altar cannot be moved.";
    return;
  }

  const sourceIndex = tile.y * SIZE + tile.x;
  const destinationIndex = destination.y * SIZE + destination.x;
  [tiles[sourceIndex], tiles[destinationIndex]] = [tiles[destinationIndex], tiles[sourceIndex]];
  tile.x = nextX;
  tile.y = nextY;
  destination.x = selectedTile.x;
  destination.y = selectedTile.y;
  selectedTile = { x: nextX, y: nextY };
  statusText.textContent = "Symmetry shard repositioned.";
  update();
}

function moveShardTo(source, destination) {
  if (source.source || source.target || destination.source || destination.target) {
    statusText.textContent = "The moon source and crystal altar cannot be moved.";
    return;
  }
  const sourceIndex = source.y * SIZE + source.x;
  const destinationIndex = destination.y * SIZE + destination.x;
  [tiles[sourceIndex], tiles[destinationIndex]] = [tiles[destinationIndex], tiles[sourceIndex]];
  const sourcePosition = { x: source.x, y: source.y };
  source.x = destination.x;
  source.y = destination.y;
  destination.x = sourcePosition.x;
  destination.y = sourcePosition.y;
  selectedTile = { x: source.x, y: source.y };
  statusText.textContent = "Mirror shard moved with the mouse.";
  update();
}

function startHazardCycle() {
  clearInterval(hazardTimerHandle);
  hazardTimerHandle = setInterval(() => {
    if (won || currentLevel === 1) return;
    hazardPositions = hazardPositions.map(hazard => {
      const options = [
        { x: Math.max(0, hazard.x - 1), y: hazard.y },
        { x: Math.min(SIZE - 1, hazard.x + 1), y: hazard.y },
        { x: hazard.x, y: Math.max(0, hazard.y - 1) },
        { x: hazard.x, y: Math.min(SIZE - 1, hazard.y + 1) }
      ].filter(position => !tiles[position.y * SIZE + position.x].source &&
        !tiles[position.y * SIZE + position.x].target);
      return options.length ? { ...options[Math.floor(Math.random() * options.length)], phase: hazard.phase } : hazard;
    });
    axisOffset = {
      x: axisOffset.x === 0 ? 1 : 0,
      y: axisOffset.y === 0 ? 1 : 0
    };
    statusText.textContent = "Hazards shift; the symmetry axis fractures!";
    update();
  }, 4200);
}

board.addEventListener("pointerdown", event => {
  if (gameState !== "playing") return;
  const point = boardCoordinates(event);
  const tile = tileAtPoint(point);
  if (!tile) return;
  selectedTile = { x: tile.x, y: tile.y };
  board.focus({ preventScroll: true });
  if (!tile.source && !tile.target) {
    dragState = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      tile,
      moved: false
    };
    board.setPointerCapture(event.pointerId);
  }
  render();
});

board.addEventListener("pointermove", event => {
  if (!dragState || dragState.pointerId !== event.pointerId) return;
  const distance = Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY);
  if (distance > 8) {
    dragState.moved = true;
    board.classList.add("dragging");
  }
  const point = boardCoordinates(event);
  const destination = tileAtPoint(point);
  board.classList.toggle("drop-target", Boolean(destination && !destination.source && !destination.target));
});

board.addEventListener("pointerleave", event => {
  if (!dragState) board.classList.remove("drop-target");
});

board.addEventListener("pointerup", event => {
  if (!dragState || dragState.pointerId !== event.pointerId) return;
  const point = boardCoordinates(event);
  const destination = tileAtPoint(point);
  const tile = dragState.tile;
  const moved = dragState.moved;
  dragState = null;
  board.classList.remove("dragging", "drop-target");
  board.releasePointerCapture(event.pointerId);

  if (moved && destination && !destination.source && !destination.target) {
    moveShardTo(tile, destination);
  } else if (!moved) {
    rotateTile(tile);
  }
});

board.addEventListener("pointercancel", event => {
  if (!dragState || dragState.pointerId !== event.pointerId) return;
  dragState = null;
  board.classList.remove("dragging", "drop-target");
});

board.addEventListener("keydown", event => {
  if (gameState !== "playing") return;
  const moves = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1]
  };
  if (event.key === "Tab") return;
  if (moves[event.key]) {
    event.preventDefault();
    const [dx, dy] = moves[event.key];
    if (event.shiftKey) {
      repositionShard(dx, dy);
    } else {
      selectedTile.x = Math.max(0, Math.min(SIZE - 1, selectedTile.x + dx));
      selectedTile.y = Math.max(0, Math.min(SIZE - 1, selectedTile.y + dy));
    }
  } else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    const tile = tiles[selectedTile.y * SIZE + selectedTile.x];
    if (!tile.source && !tile.target) rotateTile(tile);
  } else if (event.key === "Escape") {
    event.preventDefault();
    statusText.textContent = "Shard repositioning cancelled.";
  } else {
    return;
  }
  render();
});

board.addEventListener("wheel", event => {
  if (gameState !== "playing") return;
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const tile = tiles[selectedTile.y * SIZE + selectedTile.x];
  if (!tile.source && !tile.target) rotateTile(tile);
}, { passive: false });

mirrorButtons.forEach(button => {
  button.addEventListener("click", () => {
    mirrorMode = button.dataset.mirror;
    mirrorButtons.forEach(option => option.setAttribute("aria-pressed", option === button ? "true" : "false"));
    statusText.textContent = `${mirrorMode[0].toUpperCase()}${mirrorMode.slice(1)} mirror shard is active.`;
    render();
  });
});

window.addEventListener("resize", resizeCanvas);

function startGame() {
  stopAnimationLoops();
  won = false;
  setGameState("playing");
  selectedTile = { x: 0, y: 0 };
  hintTile = null;
  tidePhase = "flood";
  tideSeconds = 12;
  score = 0;
  createTiles();
  makeCurrentPuzzleEasier();
  update();
  statusText.textContent = "Start by clicking a glass shard to rotate it.";
  tideName.textContent = currentLevel === 1 ? "Steady tide" : "Flood tide";
  tideTimer.textContent = currentLevel === 1 ? "∞" : "12s";
  tideDirection.textContent = currentLevel === 1 ? "→ Steady" : "↑ Flood";
  countdownValue.textContent = currentLevel === 1 ? "∞" : "12s";
  scoreValue.textContent = "0";
  startDefeatTimer();
  updateLevelAvailability();
}

hintButton.addEventListener("click", revealHint);
resetButton.addEventListener("click", startGame);
playAgainButton.addEventListener("click", startGame);
tryAgainButton.addEventListener("click", startGame);
retryLevelButton.addEventListener("click", startGame);
nextLevelButton.addEventListener("click", () => {
  if (currentLevel >= 5) {
    selectLevel(1);
  } else {
    selectLevel(currentLevel + 1);
  }
});
levelButtons.forEach(button => {
  button.addEventListener("click", () => selectLevel(Number(button.dataset.level)));
});
pauseButton.addEventListener("click", () => {
  setGameState(gameState === "paused" ? "playing" : "paused");
});
resumeButton.addEventListener("click", () => setGameState("playing"));

startGame();
resizeCanvas();