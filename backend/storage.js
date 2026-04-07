const fs = require("node:fs/promises");
const path = require("node:path");

const STATS_FILE = path.join(__dirname, "stats-db.json");
const LEVELS_COLLECTION = "levelStats";
const USERS_COLLECTION = "users";

const localCache = {
  loaded: false,
  levels: {},
  users: {},
};

const remoteCache = {
  levels: new Map(),
  users: new Map(),
};

let firestoreDb;

function cloneValue(value) {
  if (value == null) {
    return value;
  }

  return JSON.parse(JSON.stringify(value));
}

function toSafeInteger(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : fallback;
}

function normalizeLevelEntry(value) {
  return {
    attempts: toSafeInteger(value?.attempts),
    solved: toSafeInteger(value?.solved),
    updatedAt: toSafeInteger(value?.updatedAt),
  };
}

function createDefaultLevelEntry() {
  return {
    attempts: 0,
    solved: 0,
    updatedAt: 0,
  };
}

function isFirestoreEnabled() {
  const explicitMode = (process.env.BACKEND_STORAGE || "").trim().toLowerCase();

  if (explicitMode === "local") {
    return false;
  }

  if (explicitMode === "firestore") {
    return true;
  }

  return Boolean(
    process.env.FUNCTION_TARGET ||
    process.env.K_SERVICE ||
    process.env.FIREBASE_CONFIG,
  );
}

function getFirestoreDb() {
  if (!isFirestoreEnabled()) {
    return null;
  }

  if (firestoreDb) {
    return firestoreDb;
  }

  const { getApps, initializeApp } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");

  const app = getApps()[0] || initializeApp();
  firestoreDb = getFirestore(app);
  return firestoreDb;
}

async function ensureLocalLoaded() {
  if (localCache.loaded) {
    return;
  }

  localCache.loaded = true;

  try {
    const raw = await fs.readFile(STATS_FILE, "utf8");
    const parsed = JSON.parse(raw);

    if (parsed && typeof parsed === "object") {
      if (parsed.levels && typeof parsed.levels === "object") {
        localCache.levels = parsed.levels;
      }

      if (parsed.users && typeof parsed.users === "object") {
        localCache.users = parsed.users;
      }
    }
  } catch (error) {
    if (error && error.code !== "ENOENT") {
      console.warn(
        "No se pudieron cargar estadisticas previas:",
        error.message,
      );
    }
  }
}

async function persistLocalCache() {
  const payload = JSON.stringify(
    {
      levels: localCache.levels,
      users: localCache.users,
    },
    null,
    2,
  );

  await fs.writeFile(STATS_FILE, payload, "utf8");
}

async function initializeStorage() {
  if (isFirestoreEnabled()) {
    getFirestoreDb();
    return;
  }

  await ensureLocalLoaded();
}

async function getLevelEntry(levelId) {
  const key = String(levelId);
  const db = getFirestoreDb();

  if (db) {
    if (remoteCache.levels.has(key)) {
      return cloneValue(remoteCache.levels.get(key));
    }

    const snapshot = await db.collection(LEVELS_COLLECTION).doc(key).get();
    const entry = snapshot.exists
      ? normalizeLevelEntry(snapshot.data())
      : createDefaultLevelEntry();

    remoteCache.levels.set(key, entry);
    return cloneValue(entry);
  }

  await ensureLocalLoaded();

  const existing = localCache.levels[key];
  if (!existing) {
    const created = createDefaultLevelEntry();
    localCache.levels[key] = created;
    return cloneValue(created);
  }

  return cloneValue(normalizeLevelEntry(existing));
}

async function saveLevelEntry(levelId, entry) {
  const key = String(levelId);
  const normalizedEntry = normalizeLevelEntry(entry);
  const db = getFirestoreDb();

  if (db) {
    remoteCache.levels.set(key, normalizedEntry);
    await db.collection(LEVELS_COLLECTION).doc(key).set(normalizedEntry);
    return;
  }

  await ensureLocalLoaded();
  localCache.levels[key] = normalizedEntry;
  await persistLocalCache();
}

async function getUser(userId) {
  const key = String(userId || "").trim();
  if (!key) {
    return null;
  }

  const db = getFirestoreDb();
  if (db) {
    if (remoteCache.users.has(key)) {
      return cloneValue(remoteCache.users.get(key));
    }

    const snapshot = await db.collection(USERS_COLLECTION).doc(key).get();
    if (!snapshot.exists) {
      return null;
    }

    const user = snapshot.data();
    remoteCache.users.set(key, user);
    return cloneValue(user);
  }

  await ensureLocalLoaded();
  return cloneValue(localCache.users[key] || null);
}

async function saveUser(user) {
  const key = String(user?.userId || "").trim();
  if (!key) {
    throw new Error("user-id-required");
  }

  const normalizedUser = cloneValue(user);
  const db = getFirestoreDb();

  if (db) {
    remoteCache.users.set(key, normalizedUser);
    await db.collection(USERS_COLLECTION).doc(key).set(normalizedUser);
    return;
  }

  await ensureLocalLoaded();
  localCache.users[key] = normalizedUser;
  await persistLocalCache();
}

module.exports = {
  getLevelEntry,
  getUser,
  initializeStorage,
  isFirestoreEnabled,
  saveLevelEntry,
  saveUser,
};
