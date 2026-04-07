export type LevelStats = {
  levelId: number;
  attempts: number;
  solved: number;
  solveRatePercent: number;
  updatedAt: number;
};

type LevelEventType = "started" | "solved";

const GAME_API_URL =
  process.env.EXPO_PUBLIC_GAME_API_URL?.trim() ||
  process.env.EXPO_PUBLIC_AUTH_API_URL?.trim() ||
  "";

function getBaseUrl() {
  return GAME_API_URL.replace(/\/$/, "");
}

function isLoopbackHost(hostname: string) {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1";
}

function shouldUseGameApi(baseUrl: string) {
  if (!baseUrl) return false;

  const location = (
    globalThis as {
      location?: { hostname?: string };
    }
  ).location;

  // En nativo o entornos sin window.location dejamos pasar.
  if (!location?.hostname) {
    return true;
  }

  // Si la app corre en localhost, permitimos localhost como backend.
  if (isLoopbackHost(location.hostname)) {
    return true;
  }

  try {
    const apiHost = new URL(baseUrl).hostname;
    return !isLoopbackHost(apiHost);
  } catch {
    return false;
  }
}

function isValidLevelId(levelId: number) {
  return Number.isInteger(levelId) && levelId > 0;
}

export function hasGameApi() {
  return shouldUseGameApi(getBaseUrl());
}

export function toCommunitySolveRateLabel(stats: LevelStats | null) {
  if (!stats) {
    return "Estadisticas globales no disponibles";
  }

  if (stats.attempts < 8) {
    return "Estadisticas globales reuniendo datos";
  }

  const percent = Math.max(
    0,
    Math.min(100, Math.round(stats.solveRatePercent)),
  );
  return `${percent}% de jugadores resolvio este nivel`;
}

export async function fetchLevelStats(
  levelId: number,
): Promise<LevelStats | null> {
  if (!hasGameApi() || !isValidLevelId(levelId)) {
    return null;
  }

  const response = await fetch(`${getBaseUrl()}/stats/levels/${levelId}`);
  if (!response.ok) {
    throw new Error("stats-fetch-failed");
  }

  return (await response.json()) as LevelStats;
}

export async function reportLevelEvent(
  levelId: number,
  eventType: LevelEventType,
): Promise<LevelStats | null> {
  if (!hasGameApi() || !isValidLevelId(levelId)) {
    return null;
  }

  const response = await fetch(
    `${getBaseUrl()}/stats/levels/${levelId}/events`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ eventType }),
    },
  );

  if (!response.ok) {
    throw new Error("stats-report-failed");
  }

  return (await response.json()) as LevelStats;
}
