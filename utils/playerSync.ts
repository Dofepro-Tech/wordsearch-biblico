export type RemoteProgress = {
  currentLevelIndex: number;
  maxUnlockedLevel: number;
};

export type RemoteEconomy = {
  coins: number;
  hints: number;
  windHints: number;
  adsRemoved: boolean;
  videoReadyAt: number;
};

export type RemoteProfile = {
  name: string;
  avatarId: string;
};

export type RemoteDailyReward = {
  streak: number;
  lastClaimDay: string | null;
  nextClaimAt: number;
};

export type RemoteDailyRace = {
  dateKey: string;
  completedLevelIds: number[];
  claimed: boolean;
};

export type RemotePlayerState = {
  progress: RemoteProgress;
  economy: RemoteEconomy;
  profile: RemoteProfile;
  dailyReward: RemoteDailyReward;
  dailyRace: RemoteDailyRace;
  updatedAt: number;
};

type RemoteProvider = "google" | "facebook" | "email";

type RemoteSessionRequest = {
  userId?: string;
  provider: RemoteProvider;
  displayName: string;
  email?: string;
};

type RemoteSessionResponse = {
  userId: string;
  provider: RemoteProvider;
  displayName: string;
  email?: string;
  state: RemotePlayerState;
};

const BACKEND_API_URL =
  process.env.EXPO_PUBLIC_GAME_API_URL?.trim() ||
  process.env.EXPO_PUBLIC_AUTH_API_URL?.trim() ||
  "";

function getBaseUrl() {
  return BACKEND_API_URL.replace(/\/$/, "");
}

function isLoopbackHost(hostname: string) {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1";
}

function shouldUseRemoteApi(baseUrl: string) {
  if (!baseUrl) return false;

  const location = (
    globalThis as {
      location?: { hostname?: string };
    }
  ).location;

  if (!location?.hostname) {
    return true;
  }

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

export function hasPlayerSyncApi() {
  return shouldUseRemoteApi(getBaseUrl());
}

export async function openRemotePlayerSession(
  payload: RemoteSessionRequest,
): Promise<RemoteSessionResponse | null> {
  if (!hasPlayerSyncApi()) {
    return null;
  }

  const response = await fetch(`${getBaseUrl()}/users/session`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error("remote-session-failed");
  }

  return (await response.json()) as RemoteSessionResponse;
}

export async function fetchRemotePlayerState(
  userId: string,
): Promise<RemotePlayerState | null> {
  if (!hasPlayerSyncApi() || !userId.trim()) {
    return null;
  }

  const response = await fetch(
    `${getBaseUrl()}/users/${encodeURIComponent(userId)}/state`,
  );

  if (!response.ok) {
    throw new Error("remote-state-fetch-failed");
  }

  const payload = (await response.json()) as {
    state?: RemotePlayerState;
  };

  return payload.state || null;
}

export async function saveRemotePlayerState(
  userId: string,
  state: Omit<RemotePlayerState, "updatedAt">,
): Promise<RemotePlayerState | null> {
  if (!hasPlayerSyncApi() || !userId.trim()) {
    return null;
  }

  const response = await fetch(
    `${getBaseUrl()}/users/${encodeURIComponent(userId)}/state`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(state),
    },
  );

  if (!response.ok) {
    throw new Error("remote-state-save-failed");
  }

  const payload = (await response.json()) as {
    state?: RemotePlayerState;
  };

  return payload.state || null;
}
