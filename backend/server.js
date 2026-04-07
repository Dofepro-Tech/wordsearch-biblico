const express = require("express");
const cors = require("cors");
const crypto = require("node:crypto");
const {
  getLevelEntry,
  getUser,
  initializeStorage,
  saveLevelEntry,
  saveUser,
} = require("./storage");

const PORT = Number(process.env.PORT || 4000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "*";

const app = express();

app.use(
  cors({
    origin: CLIENT_ORIGIN === "*" ? true : CLIENT_ORIGIN,
  }),
);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "palabra-viva-backend" });
});

app.get("/stats/levels/:levelId", async (req, res) => {
  const levelId = parseLevelId(req.params.levelId);
  if (!levelId) {
    res.status(400).json({ error: "invalid-level-id" });
    return;
  }

  try {
    const entry = await getLevelEntry(levelId);
    res.json(getLevelStatsPayload(levelId, entry));
  } catch {
    res.status(500).json({ error: "stats-load-failed" });
  }
});

app.post("/stats/levels/:levelId/events", async (req, res) => {
  const levelId = parseLevelId(req.params.levelId);
  if (!levelId) {
    res.status(400).json({ error: "invalid-level-id" });
    return;
  }

  const eventType = req.body?.eventType;
  if (eventType !== "started" && eventType !== "solved") {
    res.status(400).json({ error: "invalid-event-type" });
    return;
  }

  let entry;

  try {
    entry = await getLevelEntry(levelId);
  } catch {
    res.status(500).json({ error: "stats-load-failed" });
    return;
  }

  if (eventType === "started") {
    entry.attempts += 1;
  }

  if (eventType === "solved") {
    entry.solved += 1;

    // Evita porcentajes > 100 si llega un solve sin started previo.
    if (entry.solved > entry.attempts) {
      entry.attempts = entry.solved;
    }
  }

  entry.updatedAt = Date.now();

  try {
    await saveLevelEntry(levelId, entry);
  } catch {
    res.status(500).json({ error: "stats-persist-failed" });
    return;
  }

  res.json(getLevelStatsPayload(levelId, entry));
});

app.post("/users/session", async (req, res) => {
  const { userId, provider, displayName, email } = req.body || {};

  if (!provider) {
    res.status(400).json({ error: "provider-required" });
    return;
  }

  try {
    const user = upsertUserSession({
      userId,
      provider,
      displayName,
      email,
    });

    await saveUser(user);
    res.json(toUserSessionResponse(user));
  } catch (error) {
    res.status(500).json({
      error: "session-create-failed",
      detail: error instanceof Error ? error.message : "unknown-error",
    });
  }
});

app.get("/users/:userId/state", async (req, res) => {
  const user = await getUser(req.params.userId);

  if (!user) {
    res.status(404).json({ error: "user-not-found" });
    return;
  }

  res.json(toUserSessionResponse(user));
});

app.put("/users/:userId/state", async (req, res) => {
  const user = await getUser(req.params.userId);

  if (!user) {
    res.status(404).json({ error: "user-not-found" });
    return;
  }

  try {
    user.state = normalizeStatePayload(req.body || {}, user);
    user.profile = user.state.profile;
    user.displayName = user.profile.name || user.displayName;
    user.updatedAt = Date.now();

    await saveUser(user);
    res.json(toUserSessionResponse(user));
  } catch (error) {
    res.status(400).json({
      error: "invalid-state-payload",
      detail: error instanceof Error ? error.message : "unknown-error",
    });
  }
});

app.post("/auth/social/validate", async (req, res) => {
  const { provider, accessToken, idToken, displayName, email } = req.body || {};

  if (!provider || (!accessToken && !idToken)) {
    res.status(400).json({
      error: "provider-and-token-required",
    });
    return;
  }

  try {
    const profile =
      provider === "google"
        ? await fetchGoogleProfile({ accessToken, idToken })
        : provider === "facebook"
          ? await fetchFacebookProfile(accessToken)
          : null;

    if (!profile) {
      res.status(400).json({ error: "unsupported-provider" });
      return;
    }

    const user = upsertUserSession({
      provider,
      displayName: profile.displayName || displayName || "Jugador",
      email: profile.email || email,
    });

    await saveUser(user);

    res.json({
      userId: user.userId,
      provider,
      displayName: user.displayName,
      email: user.email,
    });
  } catch (error) {
    res.status(401).json({
      error: "invalid-social-token",
      detail: error instanceof Error ? error.message : "unknown-error",
    });
  }
});

function parseLevelId(value) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return 0;
  }

  return parsed;
}

function getLevelStatsPayload(levelId, entry) {
  const solveRatePercent =
    entry.attempts > 0 ? (entry.solved / entry.attempts) * 100 : 0;

  return {
    levelId,
    attempts: entry.attempts,
    solved: entry.solved,
    solveRatePercent: Number(solveRatePercent.toFixed(2)),
    updatedAt: entry.updatedAt,
  };
}

function toUserSessionResponse(user) {
  return {
    userId: user.userId,
    provider: user.provider,
    displayName: user.displayName,
    email: user.email,
    state: user.state,
  };
}

function normalizeText(value, fallback = "") {
  return typeof value === "string" ? value.trim() || fallback : fallback;
}

function normalizeEmail(value) {
  const email = normalizeText(value).toLowerCase();
  return email || undefined;
}

function shouldReplaceProfileName(existingName) {
  const normalized = normalizeText(existingName).toLowerCase();
  return (
    normalized.length === 0 ||
    normalized === "invitado" ||
    normalized.startsWith("jugador")
  );
}

function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function createDefaultState(defaultName = "Jugador") {
  return {
    progress: {
      currentLevelIndex: 0,
      maxUnlockedLevel: 0,
    },
    economy: {
      coins: 0,
      hints: 0,
      windHints: 0,
      adsRemoved: false,
      videoReadyAt: 0,
    },
    profile: {
      name: normalizeText(defaultName, "Jugador"),
      avatarId: "cat",
    },
    dailyReward: {
      streak: 0,
      lastClaimDay: null,
      nextClaimAt: 0,
    },
    dailyRace: {
      dateKey: getLocalDateKey(),
      completedLevelIds: [],
      claimed: false,
    },
    updatedAt: 0,
  };
}

function toSafeInteger(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : fallback;
}

function normalizeCompletedLevels(value) {
  if (!Array.isArray(value)) return [];

  return Array.from(
    new Set(
      value
        .map((item) => Number(item))
        .filter((item) => Number.isInteger(item) && item > 0),
    ),
  );
}

function normalizeStatePayload(input, user) {
  const base = createDefaultState(user.profile?.name || user.displayName);
  const current = user.state || base;

  return {
    progress: {
      currentLevelIndex: toSafeInteger(
        input.progress?.currentLevelIndex,
        current.progress?.currentLevelIndex ?? 0,
      ),
      maxUnlockedLevel: toSafeInteger(
        input.progress?.maxUnlockedLevel,
        current.progress?.maxUnlockedLevel ?? 0,
      ),
    },
    economy: {
      coins: toSafeInteger(input.economy?.coins, current.economy?.coins ?? 0),
      hints: toSafeInteger(input.economy?.hints, current.economy?.hints ?? 0),
      windHints: toSafeInteger(
        input.economy?.windHints,
        current.economy?.windHints ?? 0,
      ),
      adsRemoved:
        typeof input.economy?.adsRemoved === "boolean"
          ? input.economy.adsRemoved
          : Boolean(current.economy?.adsRemoved),
      videoReadyAt: toSafeInteger(
        input.economy?.videoReadyAt,
        current.economy?.videoReadyAt ?? 0,
      ),
    },
    profile: {
      name: normalizeText(
        input.profile?.name,
        current.profile?.name || user.displayName || "Jugador",
      ),
      avatarId: normalizeText(
        input.profile?.avatarId,
        current.profile?.avatarId || "cat",
      ),
    },
    dailyReward: {
      streak: toSafeInteger(
        input.dailyReward?.streak,
        current.dailyReward?.streak ?? 0,
      ),
      lastClaimDay:
        input.dailyReward?.lastClaimDay === null
          ? null
          : normalizeText(
              input.dailyReward?.lastClaimDay,
              current.dailyReward?.lastClaimDay || "",
            ) || null,
      nextClaimAt: toSafeInteger(
        input.dailyReward?.nextClaimAt,
        current.dailyReward?.nextClaimAt ?? 0,
      ),
    },
    dailyRace: {
      dateKey: normalizeText(
        input.dailyRace?.dateKey,
        current.dailyRace?.dateKey || getLocalDateKey(),
      ),
      completedLevelIds: normalizeCompletedLevels(
        input.dailyRace?.completedLevelIds ??
          current.dailyRace?.completedLevelIds,
      ),
      claimed:
        typeof input.dailyRace?.claimed === "boolean"
          ? input.dailyRace.claimed
          : Boolean(current.dailyRace?.claimed),
    },
    updatedAt: Date.now(),
  };
}

function createUserId(provider, email, displayName) {
  const base = `${provider}:${normalizeEmail(email) || normalizeText(displayName, "jugador")}`;
  return crypto.createHash("sha1").update(base).digest("hex").slice(0, 24);
}

async function upsertUserSession({ userId, provider, displayName, email }) {
  const normalizedProvider = normalizeText(provider, "email");
  const normalizedEmail = normalizeEmail(email);
  const normalizedDisplayName = normalizeText(
    displayName,
    normalizedEmail || "Jugador",
  );
  const normalizedUserId = normalizeText(userId);

  const existingByProvidedId = normalizedUserId
    ? await getUser(normalizedUserId)
    : null;

  const resolvedUserId =
    normalizedUserId && existingByProvidedId
      ? normalizedUserId
      : createUserId(
          normalizedProvider,
          normalizedEmail,
          normalizedDisplayName,
        );

  const existing = existingByProvidedId || (await getUser(resolvedUserId));
  const now = Date.now();

  if (existing) {
    existing.provider = normalizedProvider;
    existing.email = normalizedEmail || existing.email;
    existing.displayName = normalizedDisplayName || existing.displayName;
    existing.state = normalizeStatePayload(existing.state || {}, existing);

    if (shouldReplaceProfileName(existing.profile?.name)) {
      existing.state.profile.name = normalizedDisplayName;
    }

    existing.profile = existing.state.profile;
    existing.updatedAt = now;
    return existing;
  }

  const created = {
    userId: resolvedUserId,
    provider: normalizedProvider,
    email: normalizedEmail,
    displayName: normalizedDisplayName,
    profile: {
      name: normalizedDisplayName,
      avatarId: "cat",
    },
    state: createDefaultState(normalizedDisplayName),
    createdAt: now,
    updatedAt: now,
  };

  return created;
}

async function fetchGoogleProfile({ accessToken, idToken }) {
  if (accessToken) {
    const response = await fetch(
      "https://www.googleapis.com/oauth2/v3/userinfo",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (response.ok) {
      const profile = await response.json();

      return {
        displayName: profile.name || profile.given_name,
        email: profile.email,
      };
    }
  }

  if (idToken) {
    const response = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
    );

    if (!response.ok) {
      throw new Error("google-tokeninfo-failed");
    }

    const profile = await response.json();

    return {
      displayName: profile.name || profile.given_name,
      email: profile.email,
    };
  }

  throw new Error("google-token-missing");
}

async function fetchFacebookProfile(accessToken) {
  const response = await fetch(
    `https://graph.facebook.com/me?fields=id,name,email&access_token=${accessToken}`,
  );

  if (!response.ok) {
    throw new Error("facebook-graph-failed");
  }

  const profile = await response.json();

  return {
    displayName: profile.name,
    email: profile.email,
  };
}

async function startServer() {
  await initializeStorage();

  return app.listen(PORT, () => {
    console.log(`Palabra Viva backend escuchando en http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  void startServer();
}

module.exports = {
  app,
  initializeBackend: initializeStorage,
  startServer,
};
