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

const board = document.querySelector("#board");
const statusText = document.querySelector("#status");
const starCount = document.querySelector("#starCount");
const progressFill = document.querySelector("#progressFill");
const hintButton = document.querySelector("#hintButton");
const resetButton = document.querySelector("#resetButton");
const playAgainButton = document.querySelector("#playAgainButton");
const winOverlay = document.querySelector("#winOverlay");

let tiles = [];
let won = false;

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

  const pathTiles = PATH.map(([x, y]) => tiles[y * SIZE + x]);
  pathTiles.forEach((tile, index) => {
    const previous = index === 0 ? [0, 2] : PATH[index - 1];
    const next = index === pathTiles.length - 1 ? [4, 2] : PATH[index + 1];
    tile.connections = [directionFrom(tile.x, tile.y, previous), directionFrom(tile.x, tile.y, next)].sort();
    tile.solution = [...tile.connections];
    tile.type = tile.connections.includes("N") && tile.connections.includes("S") ? "straight" : "corner";
  });

  const source = tiles[2 * SIZE];
  source.source = true;
  source.connections = ["E"];
  source.solution = ["E"];
  source.type = "source";

  const target = tiles[2 * SIZE + 4];
  target.target = true;
  target.connections = ["W"];
  target.solution = ["W"];
  target.type = "target";

  tiles.forEach(tile => {
    if (tile.source || tile.target) {
      tile.rotation = 0;
    } else {
      tile.rotation = Math.floor(Math.random() * 4);
      tile.connections = rotateConnections(tile.solution, tile.rotation);
    }
  });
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

function isConnected(tile, direction) {
  return tile.connections.includes(direction);
}

function propagateLight() {
  tiles.forEach(tile => tile.energized = false);
  const queue = [{ x: 0, y: 2, entry: "E" }];
  const seen = new Set();
  const reachedStars = new Set();

  while (queue.length) {
    const current = queue.shift();
    const tile = tiles[current.y * SIZE + current.x];
    const cellKey = key(current.x, current.y);
    if (seen.has(cellKey) || current.x < 0 || current.x >= SIZE || current.y < 0 || current.y >= SIZE) continue;
    seen.add(cellKey);

    if (tile.source) {
      tile.energized = true;
    } else if (tile.energized === false) {
      tile.energized = true;
    }

    if (tile.target) continue;
    if (STAR_CELLS.has(cellKey)) reachedStars.add(cellKey);

    tile.connections.forEach(direction => {
      const [dx, dy] = DIRECTIONS[direction];
      const nextX = current.x + dx;
      const nextY = current.y + dy;
      const nextTile = tiles[nextY * SIZE + nextX];
      if (!nextTile || !nextTile.connections.includes(OPPOSITE[direction])) return;
      queue.push({ x: nextX, y: nextY, entry: OPPOSITE[direction] });
    });
  }

  return reachedStars;
}

function render() {
  board.innerHTML = "";
  tiles.forEach(tile => {
    const element = document.createElement("button");
    element.type = "button";
    element.className = `tile ${tile.type}${tile.energized ? " energized" : ""}`;
    element.dataset.x = tile.x;
    element.dataset.y = tile.y;
    element.setAttribute("aria-label", tile.source ? "Moon source" : tile.target ? "Crystal altar" : `Glass pane at column ${tile.x + 1}, row ${tile.y + 1}`);
    element.setAttribute("role", "gridcell");

    if (STAR_CELLS.has(key(tile.x, tile.y))) element.classList.add("starred");
    if (tile.source) element.classList.add("source-tile");
    if (tile.target) element.classList.add("target-tile");
    if (tile.source || tile.target) {
      element.textContent = tile.source ? "☾" : "✧";
    } else {
      const facet = document.createElement("span");
      facet.className = "facet";
      facet.style.setProperty("--rotation", `${tile.rotation * 90}deg`);
      element.append(facet);
      element.addEventListener("click", () => rotateTile(tile));
    }
    board.append(element);
  });
}

function update() {
  const stars = propagateLight();
  render();

  const count = stars.size;
  starCount.textContent = count;
  progressFill.style.width = `${(count / 3) * 100}%`;

  const target = tiles[2 * SIZE + 4];
  if (target.energized && !won) {
    won = true;
    statusText.textContent = "The altar shines. The Moonwell is restored!";
    setTimeout(() => winOverlay.hidden = false, 450);
  } else if (count === 3) {
    statusText.textContent = "All seals are awake. Complete the final path!";
  } else if (count > 0) {
    statusText.textContent = "A star seal responds to the moonbeam.";
  } else {
    statusText.textContent = "The panes are waiting...";
  }
}

function rotateTile(tile) {
  if (won) return;
  tile.rotation = (tile.rotation + 1) % 4;
  tile.connections = rotateConnections(tile.solution, tile.rotation);
  update();
}

function revealHint() {
  if (won) return;
  const incorrect = tiles.filter(tile => !tile.source && !tile.target && tile.rotation !== 0);
  if (!incorrect.length) {
    statusText.textContent = "Every pane is already aligned.";
    return;
  }
  const tile = incorrect[Math.floor(Math.random() * incorrect.length)];
  tile.rotation = 0;
  tile.connections = [...tile.solution];
  update();
  const tileElement = board.querySelector(`[data-x="${tile.x}"][data-y="${tile.y}"]`);
  tileElement?.classList.add("hint");
  statusText.textContent = "An old enchantment turns one pane for you.";
}

function startGame() {
  won = false;
  winOverlay.hidden = true;
  createTiles();
  update();
  statusText.textContent = "The panes are waiting...";
}

hintButton.addEventListener("click", revealHint);
resetButton.addEventListener("click", startGame);
playAgainButton.addEventListener("click", startGame);

startGame();