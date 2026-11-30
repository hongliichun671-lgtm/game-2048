(() => {
  "use strict";

  const SIZE = 4;
  const WIN_VALUE = 2048;

  // DOM
  const tileContainer = document.getElementById("tile-container");
  const scoreEl = document.getElementById("score");
  const bestEl = document.getElementById("best");
  const scoreAdditionEl = document.getElementById("score-addition");
  const gameOverOverlay = document.getElementById("game-over-overlay");
  const gameOverText = document.getElementById("game-over-text");
  const finalScoreEl = document.getElementById("final-score");
  const winOverlay = document.getElementById("win-overlay");
  const winScoreEl = document.getElementById("win-score");
  const newGameBtn = document.getElementById("new-game");
  const undoBtn = document.getElementById("undo");
  const tryAgainBtn = document.getElementById("try-again");
  const keepPlayingBtn = document.getElementById("keep-playing");
  const newGameWinBtn = document.getElementById("new-game-win");
  const gameContainer = document.getElementById("game-container");

  // State
  let grid = [];
  let score = 0;
  let best = parseInt(localStorage.getItem("best2048") || "0", 10);
  let won = false;
  let keepPlaying = false;
  let gameOver = false;
  let history = [];
  let tileId = 0;

  // Tile positions (for animation)
  let tiles = new Map(); // id -> { value, row, col, el, mergedFrom }

  bestEl.textContent = best;

  // --- Helpers ---
  function emptyGrid() {
    return Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  }

  function cloneGrid(g) {
    return g.map(row => row.map(cell => cell ? { ...cell } : null));
  }

  function getCellSize() {
    const style = getComputedStyle(document.documentElement);
    return parseFloat(style.getPropertyValue("--cell-size"));
  }

  function getGap() {
    const style = getComputedStyle(document.documentElement);
    return parseFloat(style.getPropertyValue("--gap"));
  }

  function getTilePosition(row, col) {
    const cellSize = getCellSize();
    const gap = getGap();
    return {
      top: gap + row * (cellSize + gap),
      left: gap + col * (cellSize + gap)
    };
  }

  function getTileClass(value) {
    if (value <= 2048) return `tile-${value}`;
    return "tile-super";
  }

  // --- Tile Rendering ---
  function createTileElement(tile) {
    const el = document.createElement("div");
    el.className = `tile ${getTileClass(tile.value)}`;
    el.textContent = tile.value;
    const pos = getTilePosition(tile.row, tile.col);
    el.style.top = pos.top + "px";
    el.style.left = pos.left + "px";
    if (tile.isNew) el.classList.add("new");
    if (tile.isMerged) el.classList.add("merged");
    return el;
  }

  function renderTiles() {
    tileContainer.innerHTML = "";
    tiles.forEach(tile => {
      const el = createTileElement(tile);
      tileContainer.appendChild(el);
    });
  }

  function updateTileElement(tile) {
    if (!tile.el) return;
    const pos = getTilePosition(tile.row, tile.col);
    tile.el.style.top = pos.top + "px";
    tile.el.style.left = pos.left + "px";
    tile.el.className = `tile ${getTileClass(tile.value)}`;
    tile.el.textContent = tile.value;
  }

  // --- Game Logic ---
  function addRandomTile() {
    const empty = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (!grid[r][c]) empty.push({ r, c });
      }
    }
    if (empty.length === 0) return;

    const { r, c } = empty[Math.floor(Math.random() * empty.length)];
    const value = Math.random() < 0.9 ? 2 : 4;
    const id = ++tileId;
    grid[r][c] = { value, id };

    const tile = {
      id, value, row: r, col: c,
      isNew: true, isMerged: false, el: null
    };
    tiles.set(id, tile);
  }

  function saveState() {
    history.push({
      grid: cloneGrid(grid),
      score: score,
      tiles: new Map(tiles)
    });
    if (history.length > 20) history.shift();
  }

  function undo() {
    if (history.length === 0 || gameOver) return;
    const prev = history.pop();
    grid = prev.grid;
    score = prev.score;
    tiles = new Map(prev.tiles);
    won = false;
    gameOver = false;
    gameOverOverlay.classList.remove("show");
    winOverlay.classList.remove("show");
    updateScore();
    renderTiles();
  }

  function updateScore(addition = 0) {
    scoreEl.textContent = score;
    if (score > best) {
      best = score;
      localStorage.setItem("best2048", best.toString());
    }
    bestEl.textContent = best;

    if (addition > 0) {
      scoreAdditionEl.textContent = "+" + addition;
      scoreAdditionEl.style.animation = "none";
      void scoreAdditionEl.offsetWidth; // reflow
      scoreAdditionEl.style.animation = "";
    }
  }

  function move(direction) {
    if (gameOver) return;

    saveState();

    const vectors = {
      up:    { dr: -1, dc: 0 },
      down:  { dr: 1,  dc: 0 },
      left:  { dr: 0,  dc: -1 },
      right: { dr: 0,  dc: 1 }
    };

    const { dr, dc } = vectors[direction];
    let moved = false;
    let scoreAddition = 0;
    const mergedIds = new Set();
    const removedIds = new Set();

    // Build traversal order
    const rows = [...Array(SIZE).keys()];
    const cols = [...Array(SIZE).keys()];
    if (dr === 1) rows.reverse();
    if (dc === 1) cols.reverse();

    // Clear old tile elements
    tiles.forEach(t => { if (t.el) t.el.remove(); });
    tiles.clear();

    for (const r of rows) {
      for (const c of cols) {
        const cell = grid[r][c];
        if (!cell) continue;

        // Find farthest position
        let farR = r, farC = c;
        let nextR = r + dr, nextC = c + dc;

        while (
          nextR >= 0 && nextR < SIZE &&
          nextC >= 0 && nextC < SIZE &&
          !grid[nextR][nextC]
        ) {
          farR = nextR;
          farC = nextC;
          nextR += dr;
          nextC += dc;
        }

        // Check if we can merge
        const canMerge =
          nextR >= 0 && nextR < SIZE &&
          nextC >= 0 && nextC < SIZE &&
          grid[nextR][nextC] &&
          grid[nextR][nextC].value === cell.value &&
          !mergedIds.has(grid[nextR][nextC].id);

        if (canMerge) {
          const target = grid[nextR][nextC];
          const newValue = cell.value * 2;
          scoreAddition += newValue;

          // Remove source tile
          grid[r][c] = null;
          removedIds.add(cell.id);

          // Update target
          target.value = newValue;
          mergedIds.add(target.id);

          // Create merged tile
          const mergedTile = {
            id: target.id,
            value: newValue,
            row: nextR,
            col: nextC,
            isNew: false,
            isMerged: true,
            el: null
          };
          tiles.set(target.id, mergedTile);

          moved = true;
        } else if (farR !== r || farC !== c) {
          // Just move
          grid[farR][farC] = cell;
          grid[r][c] = null;

          const tile = {
            id: cell.id,
            value: cell.value,
            row: farR,
            col: farC,
            isNew: false,
            isMerged: false,
            el: null
          };
          tiles.set(cell.id, tile);
          moved = true;
        } else {
          // Stay in place
          const tile = {
            id: cell.id,
            value: cell.value,
            row: r,
            col: c,
            isNew: false,
            isMerged: false,
            el: null
          };
          tiles.set(cell.id, tile);
        }
      }
    }

    if (!moved) {
      history.pop(); // undo the save
      return;
    }

    // Add new tile
    addRandomTile();

    // Check win
    if (!won && !keepPlaying) {
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          if (grid[r][c] && grid[r][c].value >= WIN_VALUE) {
            won = true;
          }
        }
      }
    }

    score += scoreAddition;
    updateScore(scoreAddition);
    renderTiles();

    // Check game over after a short delay (for animation)
    setTimeout(() => {
      if (won && !keepPlaying) {
        winScoreEl.textContent = score;
        winOverlay.classList.add("show");
      } else if (isGameOver()) {
        gameOver = true;
        finalScoreEl.textContent = score;
        gameOverOverlay.classList.add("show");
      }
    }, 150);
  }

  function isGameOver() {
    // Check for empty cells
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (!grid[r][c]) return false;
      }
    }
    // Check for possible merges
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const val = grid[r][c].value;
        if (c + 1 < SIZE && grid[r][c + 1].value === val) return false;
        if (r + 1 < SIZE && grid[r + 1][c].value === val) return false;
      }
    }
    return true;
  }

  function newGame() {
    grid = emptyGrid();
    score = 0;
    won = false;
    keepPlaying = false;
    gameOver = false;
    history = [];
    tiles.clear();
    tileId = 0;

    gameOverOverlay.classList.remove("show");
    winOverlay.classList.remove("show");

    addRandomTile();
    addRandomTile();
    updateScore();
    renderTiles();
  }

  // --- Input Handling ---
  document.addEventListener("keydown", (e) => {
    const keyMap = {
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
      w: "up",
      s: "down",
      a: "left",
      d: "right"
    };
    const dir = keyMap[e.key];
    if (dir) {
      e.preventDefault();
      move(dir);
    }
    if (e.key === "u" || e.key === "U") {
      undo();
    }
  });

  // Touch / Swipe
  let touchStartX = 0;
  let touchStartY = 0;

  gameContainer.addEventListener("touchstart", (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  gameContainer.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    if (Math.max(absDx, absDy) < 30) return; // too short

    if (absDx > absDy) {
      move(dx > 0 ? "right" : "left");
    } else {
      move(dy > 0 ? "down" : "up");
    }
  }, { passive: true });

  // Mouse swipe (for desktop testing)
  let mouseDown = false;
  let mouseStartX = 0;
  let mouseStartY = 0;

  gameContainer.addEventListener("mousedown", (e) => {
    mouseDown = true;
    mouseStartX = e.clientX;
    mouseStartY = e.clientY;
  });

  document.addEventListener("mouseup", (e) => {
    if (!mouseDown) return;
    mouseDown = false;
    const dx = e.clientX - mouseStartX;
    const dy = e.clientY - mouseStartY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    if (Math.max(absDx, absDy) < 50) return;

    if (absDx > absDy) {
      move(dx > 0 ? "right" : "left");
    } else {
      move(dy > 0 ? "down" : "up");
    }
  });

  // Buttons
  newGameBtn.addEventListener("click", newGame);
  tryAgainBtn.addEventListener("click", newGame);
  newGameWinBtn.addEventListener("click", newGame);
  undoBtn.addEventListener("click", undo);
  keepPlayingBtn.addEventListener("click", () => {
    keepPlaying = true;
    winOverlay.classList.remove("show");
  });

  // Handle window resize - reposition tiles
  window.addEventListener("resize", () => {
    tiles.forEach(tile => {
      if (tile.el) {
        const pos = getTilePosition(tile.row, tile.col);
        tile.el.style.top = pos.top + "px";
        tile.el.style.left = pos.left + "px";
      }
    });
  });

  // Start
  newGame();
})();
