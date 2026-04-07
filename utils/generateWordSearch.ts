// utils/generateWordSearch.ts
// Generador robusto: 8 direcciones, cruces permitidos, y garantía de colocar TODAS las palabras

type Direction = { dx: number; dy: number };

const DIRECTIONS: Direction[] = [
  { dx: 1, dy: 0 }, // →
  { dx: -1, dy: 0 }, // ←
  { dx: 0, dy: 1 }, // ↓
  { dx: 0, dy: -1 }, // ↑
  { dx: 1, dy: 1 }, // ↘
  { dx: -1, dy: 1 }, // ↙
  { dx: 1, dy: -1 }, // ↗
  { dx: -1, dy: -1 }, // ↖
];

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function randInt(max: number) {
  return Math.floor(Math.random() * max);
}

function shuffle<T>(arr: T[]) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function generateWordSearch(words: string[], size: number): string[][] {
  const cleanWords = words
    .map((w) => w.toUpperCase().replace(/\s+/g, ""))
    .filter(Boolean);

  // Colocar primero las más largas (reduce fallos)
  const sorted = [...cleanWords].sort((a, b) => b.length - a.length);

  const maxBoardAttempts = 140; // reintentos de tablero completo
  const maxPlaceAttempts = 900; // reintentos por palabra

  for (let boardTry = 0; boardTry < maxBoardAttempts; boardTry++) {
    const grid: (string | null)[][] = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => null),
    );

    const placeWord = (word: string): boolean => {
      const dirs = shuffle(DIRECTIONS);

      for (let attempt = 0; attempt < maxPlaceAttempts; attempt++) {
        const dir = dirs[randInt(dirs.length)];
        const startX = randInt(size);
        const startY = randInt(size);

        let ok = true;
        const positions: { x: number; y: number }[] = [];

        for (let i = 0; i < word.length; i++) {
          const x = startX + dir.dx * i;
          const y = startY + dir.dy * i;

          if (x < 0 || y < 0 || x >= size || y >= size) {
            ok = false;
            break;
          }

          const cell = grid[y][x];

          // ✅ Cruce permitido si coincide la letra
          if (cell !== null && cell !== word[i]) {
            ok = false;
            break;
          }

          positions.push({ x, y });
        }

        if (!ok) continue;

        // Colocar
        for (let i = 0; i < positions.length; i++) {
          const { x, y } = positions[i];
          grid[y][x] = word[i];
        }

        return true;
      }

      return false;
    };

    let allPlaced = true;

    for (const w of sorted) {
      if (w.length > size) {
        allPlaced = false;
        break;
      }
      const placed = placeWord(w);
      if (!placed) {
        allPlaced = false;
        break;
      }
    }

    // ✅ Si no se pudieron colocar todas, reintenta tablero completo
    if (!allPlaced) continue;

    // Rellenar vacíos con letras aleatorias
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (grid[y][x] === null) {
          grid[y][x] = ALPHABET[randInt(ALPHABET.length)];
        }
      }
    }

    return grid as string[][];
  }

  // Si llega aquí, es que el tamaño es muy pequeño o hay demasiadas palabras largas
  throw new Error(
    "No se pudo generar el tablero: aumenta el tamaño o reduce palabras.",
  );
}
