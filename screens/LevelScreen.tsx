import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    Alert,
    Image,
    ImageBackground,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    useWindowDimensions,
    View,
} from "react-native";

import AdSenseSlot from "../components/AdSenseSlot";
import AppLoader from "../components/AppLoader";
import Confetti from "../components/Confetti";
import MonetizationBanner from "../components/MonetizationBanner";
import SafeIcon from "../components/SafeIcon";
import WordGrid from "../components/WordGrid";
import { levels } from "../data/levels";
import { initializeAds, watchRewardedAd } from "../utils/ads";
import {
    fetchLevelStats,
    reportLevelEvent,
    toCommunitySolveRateLabel,
} from "../utils/gameApi";
import {
    getRemoveAdsProductId,
    hasPurchasedProduct,
    initializeIap,
    loadStorePrices,
    purchasePack,
    purchaseRemoveAds,
} from "../utils/iap";
import {
    fetchRemotePlayerState,
    hasPlayerSyncApi,
    saveRemotePlayerState,
} from "../utils/playerSync";
import {
    playSfx,
    startBackgroundMusic,
    stopBackgroundMusic,
} from "../utils/sfx";

type Cell = { row: number; col: number };

type SavedProgress = {
  currentLevelIndex: number;
  maxUnlockedLevel: number;
};

type EconomyState = {
  coins: number;
  hints: number;
  windHints: number;
  adsRemoved: boolean;
  videoReadyAt: number;
};

type ProfileState = {
  name: string;
  avatarId: string;
};

type DailyRewardState = {
  streak: number;
  lastClaimDay: string | null;
  nextClaimAt: number;
};

type DailyRaceState = {
  dateKey: string;
  completedLevelIds: number[];
  claimed: boolean;
};

type ActiveModal =
  | null
  | "menu"
  | "profile"
  | "store"
  | "reward"
  | "race"
  | "video";

const LEGACY_STORAGE_KEY = "palabra-viva-progress-v1";
const LEGACY_ECONOMY_KEY = "palabra-viva-economy-v1";
const LEGACY_PROFILE_KEY = "palabra-viva-profile-v1";
const LEGACY_DAILY_REWARD_KEY = "palabra-viva-daily-reward-v1";
const LEGACY_DAILY_RACE_KEY = "palabra-viva-daily-race-v1";
const MIGRATION_OWNER_KEY = "palabra-viva-storage-migration-owner-v1";

const APP_LOGO = require("../assets/images/icon.png");
const BG_GAME = require("../assets/images/bg-game.jpg");
const AUTO_ADVANCE_DELAY_MS = 1400;
const ADSENSE_GAME_SLOT =
  process.env.EXPO_PUBLIC_ADSENSE_SLOT_GAME?.trim() || "";
const DEFAULT_COMMUNITY_SOLVE_RATE_LABEL =
  "Estadisticas globales reuniendo datos";

const DEFAULT_ECONOMY: EconomyState = {
  coins: 0,
  hints: 0,
  windHints: 0,
  adsRemoved: false,
  videoReadyAt: 0,
};

const DEFAULT_PROFILE: ProfileState = {
  name: "Invitado",
  avatarId: "cat",
};

const DAY_MS = 24 * 60 * 60 * 1000;

const DAILY_MILESTONES = [3, 7, 15];

// Avatares ligeros con emoji para mantener compatibilidad web y movil sin assets extra.
const AVATARS = [
  { id: "cat", emoji: "🐱", label: "Gato" },
  { id: "owl", emoji: "🦉", label: "Buho" },
  { id: "dove", emoji: "🕊️", label: "Paloma" },
  { id: "lion", emoji: "🦁", label: "Leon" },
  { id: "soldier", emoji: "🪖🛡️", label: "Soldado" },
  { id: "knight", emoji: "🛡️", label: "Guardian" },
  { id: "warrior", emoji: "⚔️", label: "Guerrero" },
  { id: "lamb", emoji: "🐑", label: "Cordero" },
  { id: "eagle", emoji: "🦅", label: "Aguila" },
  { id: "crown", emoji: "👑", label: "Rey" },
  { id: "fox", emoji: "🦊", label: "Zorro" },
  { id: "bear", emoji: "🐻", label: "Oso" },
];

const STORE_PACKAGES = [
  {
    id: "super",
    title: "Paquete Super",
    coins: 1000,
    hints: 3,
    windHints: 3,
    price: "US$6.99",
    badge: "25% mas",
  },
  {
    id: "mega",
    title: "Paquete Mega",
    coins: 3000,
    hints: 5,
    windHints: 5,
    price: "US$11.99",
    badge: "65% mas",
  },
  {
    id: "maestro",
    title: "Paquete Maestro",
    coins: 7500,
    hints: 15,
    windHints: 15,
    price: "US$24.99",
    badge: "120% mas",
  },
];

type StorePackage = (typeof STORE_PACKAGES)[number];
type StorePriceMap = Partial<Record<StorePackage["id"] | "removeAds", string>>;

const clampLevel = (value: number) => {
  const topIndex = levels.length - 1;
  return Math.max(0, Math.min(value, topIndex));
};

const safeParse = <T,>(raw: string | null, fallback: T): T => {
  if (!raw) return fallback;

  try {
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return fallback;
  }
};

const getLocalDateKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const getTomorrowStartMs = (base = Date.now()) => {
  const date = new Date(base);
  const tomorrow = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + 1,
    0,
    0,
    0,
    0,
  );

  return tomorrow.getTime();
};

const getMsUntilDayEnd = (nowMs: number) => {
  return Math.max(0, getTomorrowStartMs(nowMs) - nowMs);
};

const parseDateKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};

const dayDistance = (fromKey: string, toKey: string) => {
  const from = parseDateKey(fromKey).getTime();
  const to = parseDateKey(toKey).getTime();
  return Math.round((to - from) / DAY_MS);
};

const formatCountdown = (ms: number) => {
  if (ms <= 0) return "00:00";

  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

const getAvatarEmoji = (avatarId: string) => {
  return AVATARS.find((item) => item.id === avatarId)?.emoji ?? "🐱";
};

const getDefaultDailyRace = (): DailyRaceState => ({
  dateKey: getLocalDateKey(),
  completedLevelIds: [],
  claimed: false,
});

const getDefaultDailyReward = (): DailyRewardState => ({
  streak: 0,
  lastClaimDay: null,
  nextClaimAt: 0,
});

const normalizeStorageScope = (value?: string) => {
  const normalized = (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || "default";
};

const withScope = (baseKey: string, scope: string) => `${baseKey}-${scope}`;

function ScreenShell({ children }: { children: React.ReactNode }) {
  return (
    <ImageBackground
      source={BG_GAME}
      style={styles.screenBackground}
      resizeMode="cover"
    >
      <View style={[styles.backgroundGlow, styles.backgroundGlowTop]} />
      <View style={[styles.backgroundGlow, styles.backgroundGlowCenter]} />
      <View style={[styles.backgroundGlow, styles.backgroundGlowBottom]} />
      <View style={[styles.backgroundAccent, styles.backgroundAccentLeft]} />
      <View style={[styles.backgroundAccent, styles.backgroundAccentRight]} />
      <View style={styles.screenOverlay}>{children}</View>
    </ImageBackground>
  );
}

type LevelScreenProps = {
  onLogout?: () => Promise<void>;
  storageScopeKey?: string;
  initialDisplayName?: string;
  remoteUserId?: string;
};

export default function LevelScreen({
  onLogout,
  storageScopeKey,
  initialDisplayName,
  remoteUserId,
}: LevelScreenProps) {
  const { width, height } = useWindowDimensions();

  const storageScope = useMemo(
    () => normalizeStorageScope(storageScopeKey),
    [storageScopeKey],
  );

  const scopedKeys = useMemo(
    () => ({
      progress: withScope(LEGACY_STORAGE_KEY, storageScope),
      economy: withScope(LEGACY_ECONOMY_KEY, storageScope),
      profile: withScope(LEGACY_PROFILE_KEY, storageScope),
      dailyReward: withScope(LEGACY_DAILY_REWARD_KEY, storageScope),
      dailyRace: withScope(LEGACY_DAILY_RACE_KEY, storageScope),
    }),
    [storageScope],
  );

  const remoteSyncEnabled = useMemo(
    () => Boolean(remoteUserId) && hasPlayerSyncApi(),
    [remoteUserId],
  );

  const defaultProfile = useMemo<ProfileState>(() => {
    const cleanName = initialDisplayName?.trim();
    return {
      ...DEFAULT_PROFILE,
      name: cleanName || DEFAULT_PROFILE.name,
    };
  }, [initialDisplayName]);

  const [currentLevelIndex, setCurrentLevelIndex] = useState(0);
  const [maxUnlockedLevel, setMaxUnlockedLevel] = useState(0);
  const [economy, setEconomy] = useState<EconomyState>(DEFAULT_ECONOMY);
  const [profile, setProfile] = useState<ProfileState>(defaultProfile);
  const [dailyReward, setDailyReward] = useState<DailyRewardState>(
    getDefaultDailyReward,
  );
  const [dailyRace, setDailyRace] =
    useState<DailyRaceState>(getDefaultDailyRace);

  const [isBootReady, setIsBootReady] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);

  const [foundWords, setFoundWords] = useState<string[]>([]);
  const [foundCellKeys, setFoundCellKeys] = useState<string[]>([]);
  const [lastFoundCellKeys, setLastFoundCellKeys] = useState<string[]>([]);
  const [shakeKey, setShakeKey] = useState(0);
  const [gridDragging, setGridDragging] = useState(false);

  const [showVictoryScreen, setShowVictoryScreen] = useState(false);
  const [showVictoryResetAction, setShowVictoryResetAction] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);

  const [draftName, setDraftName] = useState(defaultProfile.name);
  const [draftAvatarId, setDraftAvatarId] = useState(defaultProfile.avatarId);

  const [nowMs, setNowMs] = useState(Date.now());
  const [autoAdvanceTarget, setAutoAdvanceTarget] = useState<number | null>(
    null,
  );
  const [autoAdvanceNotice, setAutoAdvanceNotice] = useState<string | null>(
    null,
  );
  const [communitySolveRateLabel, setCommunitySolveRateLabel] = useState(
    DEFAULT_COMMUNITY_SOLVE_RATE_LABEL,
  );
  const [storePrices, setStorePrices] = useState<StorePriceMap>({});
  const [purchaseInFlightId, setPurchaseInFlightId] = useState<string | null>(
    null,
  );
  const [iapEnabled, setIapEnabled] = useState(false);
  const [iapMessage, setIapMessage] = useState<string | null>(null);
  const [videoRewardInFlight, setVideoRewardInFlight] = useState(false);
  const [rewardedAdsEnabled, setRewardedAdsEnabled] = useState(false);
  const [bannerAdsEnabled, setBannerAdsEnabled] = useState(false);
  const [adsMessage, setAdsMessage] = useState<string | null>(null);

  const level = levels[currentLevelIndex];
  const total = level.words.length;
  const foundCount = foundWords.length;
  const totalLevels = levels.length;
  const removeAdsProductId = getRemoveAdsProductId();

  const isCompactWidth = width < 420;
  const isShortScreen = height < 780;
  const useCompactLayout = isCompactWidth || isShortScreen;
  const contentWidth = Math.min(
    Math.max(width - (useCompactLayout ? 14 : 20), 272),
    460,
  );
  const gridAvailableWidth = Math.max(
    contentWidth - (useCompactLayout ? 44 : 28),
    220,
  );

  const progressRatio = useMemo(
    () => (total ? foundCount / total : 0),
    [foundCount, total],
  );

  const todayKey = useMemo(() => getLocalDateKey(new Date(nowMs)), [nowMs]);

  const raceProgressCount =
    dailyRace.dateKey === todayKey ? dailyRace.completedLevelIds.length : 0;

  const raceClaimable = raceProgressCount >= 3 && !dailyRace.claimed;

  const dailyRewardClaimable =
    dailyReward.lastClaimDay !== todayKey && nowMs >= dailyReward.nextClaimAt;

  const nextDailyRewardCountdown = formatCountdown(
    Math.max(0, dailyReward.nextClaimAt - nowMs),
  );

  const nextDailyRaceCountdown = formatCountdown(getMsUntilDayEnd(nowMs));

  const videoRewardClaimable = nowMs >= economy.videoReadyAt;
  const videoRewardCaption = rewardedAdsEnabled
    ? "La recompensa se acredita cuando terminas el anuncio."
    : adsMessage ||
      (__DEV__
        ? "Modo prueba activo: este flujo usa recompensa simulada."
        : "Video recompensado no disponible por ahora.");

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!isBootReady) return;

    void startBackgroundMusic();

    return () => {
      void stopBackgroundMusic();
    };
  }, [isBootReady]);

  useEffect(() => {
    let isMounted = true;

    const restoreData = async () => {
      try {
        const [
          rawScopedProgress,
          rawScopedEconomy,
          rawScopedProfile,
          rawScopedDailyReward,
          rawScopedDailyRace,
          rawLegacyProgress,
          rawLegacyEconomy,
          rawLegacyProfile,
          rawLegacyDailyReward,
          rawLegacyDailyRace,
          migrationOwner,
        ] = await Promise.all([
          AsyncStorage.getItem(scopedKeys.progress),
          AsyncStorage.getItem(scopedKeys.economy),
          AsyncStorage.getItem(scopedKeys.profile),
          AsyncStorage.getItem(scopedKeys.dailyReward),
          AsyncStorage.getItem(scopedKeys.dailyRace),
          AsyncStorage.getItem(LEGACY_STORAGE_KEY),
          AsyncStorage.getItem(LEGACY_ECONOMY_KEY),
          AsyncStorage.getItem(LEGACY_PROFILE_KEY),
          AsyncStorage.getItem(LEGACY_DAILY_REWARD_KEY),
          AsyncStorage.getItem(LEGACY_DAILY_RACE_KEY),
          AsyncStorage.getItem(MIGRATION_OWNER_KEY),
        ]);

        const hasScopedData =
          Boolean(rawScopedProgress) ||
          Boolean(rawScopedEconomy) ||
          Boolean(rawScopedProfile) ||
          Boolean(rawScopedDailyReward) ||
          Boolean(rawScopedDailyRace);

        const shouldUseLegacyData =
          !hasScopedData &&
          (migrationOwner === null || migrationOwner === storageScope);

        const rawProgress =
          rawScopedProgress ?? (shouldUseLegacyData ? rawLegacyProgress : null);
        const rawEconomy =
          rawScopedEconomy ?? (shouldUseLegacyData ? rawLegacyEconomy : null);
        const rawProfile =
          rawScopedProfile ?? (shouldUseLegacyData ? rawLegacyProfile : null);
        const rawDailyReward =
          rawScopedDailyReward ??
          (shouldUseLegacyData ? rawLegacyDailyReward : null);
        const rawDailyRace =
          rawScopedDailyRace ??
          (shouldUseLegacyData ? rawLegacyDailyRace : null);

        const savedProgress = safeParse<Partial<SavedProgress>>(
          rawProgress,
          {},
        );
        const restoredMax = clampLevel(savedProgress.maxUnlockedLevel ?? 0);
        const restoredCurrent = clampLevel(
          Math.min(restoredMax, savedProgress.currentLevelIndex ?? 0),
        );

        const restoredEconomy = safeParse<EconomyState>(
          rawEconomy,
          DEFAULT_ECONOMY,
        );
        const restoredProfile = safeParse<ProfileState>(
          rawProfile,
          defaultProfile,
        );
        const restoredReward = safeParse<DailyRewardState>(
          rawDailyReward,
          getDefaultDailyReward(),
        );
        const restoredRace = safeParse<DailyRaceState>(
          rawDailyRace,
          getDefaultDailyRace(),
        );

        let nextCurrentLevelIndex = restoredCurrent;
        let nextMaxUnlockedLevel = restoredMax;
        let nextEconomy = restoredEconomy;
        let nextProfile = restoredProfile;
        let nextDailyReward = restoredReward;
        let nextDailyRace = restoredRace;

        if (remoteSyncEnabled && remoteUserId) {
          try {
            const remoteState = await fetchRemotePlayerState(remoteUserId);

            if (remoteState?.updatedAt) {
              nextCurrentLevelIndex = clampLevel(
                remoteState.progress?.currentLevelIndex ?? restoredCurrent,
              );
              nextMaxUnlockedLevel = clampLevel(
                remoteState.progress?.maxUnlockedLevel ?? restoredMax,
              );
              nextEconomy = {
                ...DEFAULT_ECONOMY,
                ...remoteState.economy,
              };
              nextProfile = {
                ...defaultProfile,
                ...remoteState.profile,
              };
              nextDailyReward = {
                ...getDefaultDailyReward(),
                ...remoteState.dailyReward,
              };
              nextDailyRace = {
                ...getDefaultDailyRace(),
                ...remoteState.dailyRace,
              };
            }
          } catch {
            // Si el backend remoto falla, seguimos con el estado local.
          }
        }

        if (!isMounted) return;

        setCurrentLevelIndex(nextCurrentLevelIndex);
        setMaxUnlockedLevel(nextMaxUnlockedLevel);
        setEconomy(nextEconomy);
        setProfile(nextProfile);
        setDailyReward(nextDailyReward);
        setDailyRace(nextDailyRace);

        const migrationTasks: Promise<void>[] = [];

        if (shouldUseLegacyData && !rawScopedProgress && rawLegacyProgress) {
          migrationTasks.push(
            AsyncStorage.setItem(scopedKeys.progress, rawLegacyProgress),
          );
        }
        if (shouldUseLegacyData && !rawScopedEconomy && rawLegacyEconomy) {
          migrationTasks.push(
            AsyncStorage.setItem(scopedKeys.economy, rawLegacyEconomy),
          );
        }
        if (shouldUseLegacyData && !rawScopedProfile && rawLegacyProfile) {
          migrationTasks.push(
            AsyncStorage.setItem(scopedKeys.profile, rawLegacyProfile),
          );
        }
        if (
          shouldUseLegacyData &&
          !rawScopedDailyReward &&
          rawLegacyDailyReward
        ) {
          migrationTasks.push(
            AsyncStorage.setItem(scopedKeys.dailyReward, rawLegacyDailyReward),
          );
        }
        if (shouldUseLegacyData && !rawScopedDailyRace && rawLegacyDailyRace) {
          migrationTasks.push(
            AsyncStorage.setItem(scopedKeys.dailyRace, rawLegacyDailyRace),
          );
        }

        if (shouldUseLegacyData && migrationOwner !== storageScope) {
          migrationTasks.push(
            AsyncStorage.setItem(MIGRATION_OWNER_KEY, storageScope),
          );
        }

        if (migrationTasks.length > 0) {
          void Promise.allSettled(migrationTasks);
        }
      } catch {
        // Si algo falla, usamos valores por defecto para no frenar la partida.
      } finally {
        if (isMounted) {
          setIsBootReady(true);
        }
      }
    };

    void restoreData();

    return () => {
      isMounted = false;
    };
  }, [
    defaultProfile,
    remoteSyncEnabled,
    remoteUserId,
    scopedKeys,
    storageScope,
  ]);

  useEffect(() => {
    if (!isBootReady) return;

    const payload: SavedProgress = {
      currentLevelIndex: clampLevel(currentLevelIndex),
      maxUnlockedLevel: clampLevel(maxUnlockedLevel),
    };

    void AsyncStorage.setItem(scopedKeys.progress, JSON.stringify(payload));
  }, [currentLevelIndex, isBootReady, maxUnlockedLevel, scopedKeys.progress]);

  useEffect(() => {
    if (!isBootReady) return;

    void AsyncStorage.setItem(scopedKeys.economy, JSON.stringify(economy));
  }, [economy, isBootReady, scopedKeys.economy]);

  useEffect(() => {
    if (!isBootReady) return;

    void AsyncStorage.setItem(scopedKeys.profile, JSON.stringify(profile));
  }, [isBootReady, profile, scopedKeys.profile]);

  useEffect(() => {
    if (!isBootReady) return;

    void AsyncStorage.setItem(
      scopedKeys.dailyReward,
      JSON.stringify(dailyReward),
    );
  }, [dailyReward, isBootReady, scopedKeys.dailyReward]);

  useEffect(() => {
    if (!isBootReady) return;

    void AsyncStorage.setItem(scopedKeys.dailyRace, JSON.stringify(dailyRace));
  }, [dailyRace, isBootReady, scopedKeys.dailyRace]);

  useEffect(() => {
    if (!isBootReady || !remoteSyncEnabled || !remoteUserId) return;

    const timeoutId = setTimeout(() => {
      void saveRemotePlayerState(remoteUserId, {
        progress: {
          currentLevelIndex: clampLevel(currentLevelIndex),
          maxUnlockedLevel: clampLevel(maxUnlockedLevel),
        },
        economy,
        profile,
        dailyReward,
        dailyRace,
      }).catch(() => {
        // Si no se puede sincronizar remoto, mantenemos el guardado local.
      });
    }, 800);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [
    currentLevelIndex,
    dailyRace,
    dailyReward,
    economy,
    isBootReady,
    maxUnlockedLevel,
    profile,
    remoteSyncEnabled,
    remoteUserId,
  ]);

  useEffect(() => {
    setFoundWords([]);
    setFoundCellKeys([]);
    setLastFoundCellKeys([]);
    setShakeKey(0);
    setShowVictoryScreen(false);
  }, [currentLevelIndex]);

  useEffect(() => {
    setDailyRace((prev) => {
      if (prev.dateKey === todayKey) return prev;
      return {
        dateKey: todayKey,
        completedLevelIds: [],
        claimed: false,
      };
    });
  }, [todayKey]);

  useEffect(() => {
    if (autoAdvanceTarget === null) return;

    const timer = setTimeout(() => {
      setCurrentLevelIndex(autoAdvanceTarget);
      setAutoAdvanceTarget(null);
      setAutoAdvanceNotice(null);
    }, AUTO_ADVANCE_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [autoAdvanceTarget]);

  useEffect(() => {
    if (activeModal === null) return;
    setGridDragging(false);
  }, [activeModal]);

  const refreshCommunitySolveRate = useCallback(async (levelId: number) => {
    try {
      const stats = await fetchLevelStats(levelId);
      setCommunitySolveRateLabel(toCommunitySolveRateLabel(stats));
    } catch {
      setCommunitySolveRateLabel("Estadisticas globales no disponibles");
    }
  }, []);

  useEffect(() => {
    if (!isBootReady) return;

    setCommunitySolveRateLabel("Estadisticas globales cargando...");
    void refreshCommunitySolveRate(level.id);
    void reportLevelEvent(level.id, "started").catch(() => {
      // No bloqueamos partida si el backend de stats no responde.
    });
  }, [isBootReady, level.id, refreshCommunitySolveRate]);

  useEffect(() => {
    if (!isBootReady) return;

    const timer = setInterval(() => {
      void refreshCommunitySolveRate(level.id);
    }, 15000);

    return () => {
      clearInterval(timer);
    };
  }, [isBootReady, level.id, refreshCommunitySolveRate]);

  useEffect(() => {
    if (!isBootReady) return;

    let mounted = true;

    const bootstrapPurchases = async () => {
      try {
        const init = await initializeIap();
        if (!mounted) return;

        setIapEnabled(init.enabled);

        if (!init.enabled) {
          if (init.reason === "not-native") {
            setIapMessage(
              "Modo prueba activo en web. Cobros reales solo en Android/iOS.",
            );
          } else if (init.reason === "disabled-by-config") {
            setIapMessage(
              "Tienda desactivada temporalmente. Se habilitara cuando Google Play Console este listo.",
            );
          } else {
            setIapMessage(
              "Configura EXPO_PUBLIC_RC_* para activar cobros reales.",
            );
          }
          return;
        }

        setIapMessage(null);

        const priceMap = await loadStorePrices();
        if (!mounted) return;
        setStorePrices(priceMap);

        if (removeAdsProductId) {
          const alreadyOwnsRemoveAds =
            await hasPurchasedProduct(removeAdsProductId);
          if (!mounted || !alreadyOwnsRemoveAds) return;

          setEconomy((prev) => ({
            ...prev,
            adsRemoved: true,
          }));
        }
      } catch {
        if (!mounted) return;
        setIapEnabled(false);
        setIapMessage(
          "No se pudo inicializar compras reales. La tienda queda temporalmente desactivada.",
        );
      }
    };

    void bootstrapPurchases();

    return () => {
      mounted = false;
    };
  }, [isBootReady, removeAdsProductId]);

  useEffect(() => {
    if (!isBootReady) return;

    let mounted = true;

    const bootstrapAds = async () => {
      try {
        const result = await initializeAds();
        if (!mounted) return;

        setRewardedAdsEnabled(result.rewardEnabled);
        setBannerAdsEnabled(result.bannerEnabled);
        setAdsMessage(result.message || null);
      } catch {
        if (!mounted) return;
        setRewardedAdsEnabled(false);
        setBannerAdsEnabled(false);
        setAdsMessage(
          "No se pudo iniciar anuncios en este dispositivo. Se mantiene el juego sin anuncios.",
        );
      }
    };

    void bootstrapAds();

    return () => {
      mounted = false;
    };
  }, [isBootReady]);

  const reverse = (text: string) => text.split("").reverse().join("");

  const openModal = (modal: Exclude<ActiveModal, null>) => {
    setActiveModal(modal);
    void playSfx("modal");
  };

  const closeModal = () => {
    setActiveModal(null);
    void playSfx("tap");
  };

  const registerDailyRaceProgress = (levelId: number) => {
    setDailyRace((prev) => {
      const base =
        prev.dateKey === todayKey
          ? prev
          : {
              dateKey: todayKey,
              completedLevelIds: [],
              claimed: false,
            };

      if (base.completedLevelIds.includes(levelId)) return base;

      return {
        ...base,
        completedLevelIds: [...base.completedLevelIds, levelId],
      };
    });
  };

  const clearProgress = async () => {
    try {
      await AsyncStorage.removeItem(scopedKeys.progress);
    } catch {
      // Si falla el borrado, igual reseteamos estado local.
    }

    setCurrentLevelIndex(0);
    setMaxUnlockedLevel(0);
    setFoundWords([]);
    setFoundCellKeys([]);
    setLastFoundCellKeys([]);
    setShakeKey(0);
    setShowVictoryScreen(false);
    setShowVictoryResetAction(false);
  };

  const handleResetProgress = () => {
    Alert.alert(
      "Reiniciar progreso",
      "Se borrara el avance guardado y volveras al nivel 1. ¿Deseas continuar?",
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Reiniciar",
          style: "destructive",
          onPress: () => {
            void playSfx("error");
            void clearProgress();
          },
        },
      ],
    );
  };

  const handleLevelSelect = (levelIndex: number) => {
    if (levelIndex > maxUnlockedLevel) return;

    setCurrentLevelIndex(levelIndex);
    void playSfx("tap");
  };

  const handleWordSelected = (word: string, cells: Cell[]) => {
    const reversed = reverse(word);

    const matched = level.words.includes(word)
      ? word
      : level.words.includes(reversed)
        ? reversed
        : null;

    if (!matched) {
      setShakeKey((key) => key + 1);
      void playSfx("error");
      return;
    }

    if (foundWords.includes(matched)) return;

    void playSfx("success");

    const nextFoundWords = [...foundWords, matched];
    const keys = cells.map((cell) => `${cell.row}-${cell.col}`);

    setFoundWords(nextFoundWords);
    setFoundCellKeys((prev) => {
      const set = new Set(prev);
      keys.forEach((key) => set.add(key));
      return Array.from(set);
    });
    setLastFoundCellKeys(keys);

    if (nextFoundWords.length === total) {
      // Confetti mas visible y sonido dedicado por nivel completado.
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 1900);
      registerDailyRaceProgress(level.id);
      void reportLevelEvent(level.id, "solved")
        .then((stats) => {
          setCommunitySolveRateLabel(toCommunitySolveRateLabel(stats));
        })
        .catch(() => {
          // Si falla el envio, no bloqueamos avance de nivel.
        });

      const nextLevelIndex = currentLevelIndex + 1;
      const hasNextLevel = nextLevelIndex < totalLevels;

      if (hasNextLevel) {
        void playSfx("completeLevel");
        const nextUnlockedLevel = Math.max(maxUnlockedLevel, nextLevelIndex);
        setMaxUnlockedLevel(nextUnlockedLevel);
        setEconomy((prev) => ({
          ...prev,
          coins: prev.coins + 10,
        }));
        setAutoAdvanceNotice(`+10 monedas. ${level.finalMessage}`);
        setAutoAdvanceTarget(nextLevelIndex);
        setTimeout(() => {
          void playSfx("reward");
        }, 220);
      } else {
        const completedMaxUnlocked = totalLevels - 1;
        const wasAlreadyFullyCompleted =
          maxUnlockedLevel === completedMaxUnlocked;

        setMaxUnlockedLevel(completedMaxUnlocked);
        setShowVictoryResetAction(!wasAlreadyFullyCompleted);
        setShowVictoryScreen(true);
        // Confetti + fanfarria de victoria al completar todos los niveles
        setShowConfetti(true);
        void playSfx("victory");
        setTimeout(() => setShowConfetti(false), 2100);
      }
    }
  };

  const handleOpenProfile = () => {
    setDraftName(profile.name);
    setDraftAvatarId(profile.avatarId);
    openModal("profile");
  };

  const handleSaveProfile = () => {
    const cleanName = draftName.trim();
    if (!cleanName) {
      Alert.alert("Nombre requerido", "Escribe un nombre para continuar.");
      void playSfx("error");
      return;
    }

    setProfile({
      name: cleanName,
      avatarId: draftAvatarId,
    });

    closeModal();
    void playSfx("success");
  };

  const handleLogout = () => {
    if (!onLogout) return;

    if (Platform.OS === "web") {
      closeModal();
      void onLogout();
      return;
    }

    Alert.alert(
      "Cerrar sesion",
      "Volveras a la pantalla de acceso, pero tu progreso seguira guardado en este dispositivo.",
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Cerrar sesion",
          style: "destructive",
          onPress: () => {
            closeModal();
            void onLogout();
          },
        },
      ],
    );
  };

  const grantVideoReward = () => {
    setEconomy((prev) => ({
      ...prev,
      coins: prev.coins + 25,
      videoReadyAt: Date.now() + 3 * 60 * 1000,
    }));
  };

  const handleSimulatedVideoReward = () => {
    setVideoRewardInFlight(true);
    closeModal();

    setTimeout(() => {
      grantVideoReward();
      setVideoRewardInFlight(false);
      void playSfx("videoReward");
      Alert.alert(
        "Video completado",
        "Recibiste +25 monedas (modo prueba). Configura AdMob para anuncios reales.",
      );
    }, 1800);
  };

  const handleWatchVideoReward = async () => {
    if (!videoRewardClaimable) {
      void playSfx("error");
      return;
    }

    if (videoRewardInFlight) return;

    if (!rewardedAdsEnabled) {
      if (__DEV__) {
        handleSimulatedVideoReward();
        return;
      }

      void playSfx("error");
      Alert.alert(
        "Video no disponible",
        "Los videos recompensados aun no estan activos en este dispositivo.",
      );
      return;
    }

    setVideoRewardInFlight(true);
    closeModal();

    const result = await watchRewardedAd();
    setVideoRewardInFlight(false);

    if (result === "rewarded") {
      grantVideoReward();
      void playSfx("videoReward");
      Alert.alert("Recompensa acreditada", "Recibiste +25 monedas.");
      return;
    }

    if (result === "cancelled") {
      void playSfx("cancel");
      Alert.alert(
        "Anuncio cancelado",
        "Debes completar el anuncio para recibir monedas.",
      );
      return;
    }

    if (result === "not-ready") {
      void playSfx("error");
      Alert.alert(
        "Anuncio no disponible",
        "Intenta nuevamente en unos segundos.",
      );
      return;
    }

    void playSfx("error");
    Alert.alert(
      "No se pudo mostrar el anuncio",
      "Verifica tu conexion e intentalo otra vez.",
    );
  };

  const applyPackageRewards = (pack: StorePackage, isTestMode = false) => {
    setEconomy((prev) => ({
      ...prev,
      coins: prev.coins + pack.coins,
      hints: prev.hints + pack.hints,
      windHints: prev.windHints + pack.windHints,
    }));

    void playSfx("purchase");
    Alert.alert(
      isTestMode ? "Compra simulada" : "Compra completada",
      `Se acreditaron ${pack.coins} monedas, ${pack.hints} focos y ${pack.windHints} pistas de viento.${isTestMode ? " Activa RevenueCat para cobros reales." : ""}`,
    );
  };

  const applyRemoveAdsPurchase = (isTestMode = false) => {
    setEconomy((prev) => ({
      ...prev,
      adsRemoved: true,
    }));

    void playSfx("purchase");
    Alert.alert(
      isTestMode ? "Compra simulada" : "Listo",
      isTestMode
        ? "Quitar anuncios fue simulado. En producción se cobrará con RevenueCat."
        : "Tu compra para quitar anuncios fue completada.",
    );
  };

  const handleClaimDailyReward = () => {
    if (!dailyRewardClaimable) {
      void playSfx("error");
      return;
    }

    const previousDay = dailyReward.lastClaimDay;
    const dayGap = previousDay ? dayDistance(previousDay, todayKey) : 1;

    const nextStreak = previousDay && dayGap === 1 ? dailyReward.streak + 1 : 1;

    let bonus = 0;
    if (DAILY_MILESTONES.includes(nextStreak)) {
      bonus = nextStreak === 3 ? 20 : nextStreak === 7 ? 40 : 90;
    }

    const totalCoins = 10 + bonus;

    setDailyReward({
      streak: nextStreak,
      lastClaimDay: todayKey,
      nextClaimAt: getTomorrowStartMs(),
    });

    setEconomy((prev) => ({
      ...prev,
      coins: prev.coins + totalCoins,
    }));

    void playSfx("dailyReward");
  };

  const handleClaimRaceReward = () => {
    if (!raceClaimable) {
      void playSfx("error");
      return;
    }

    setDailyRace((prev) => ({
      ...prev,
      claimed: true,
    }));

    setEconomy((prev) => ({
      ...prev,
      windHints: prev.windHints + 1,
      coins: prev.coins + 15,
    }));

    void playSfx("raceReward");
  };

  const handleBuyPackage = async (pack: StorePackage) => {
    if (purchaseInFlightId) return;

    if (!iapEnabled) {
      if (__DEV__) {
        applyPackageRewards(pack, true);
        return;
      }

      void playSfx("error");
      Alert.alert(
        "Compra no disponible",
        "Las compras reales aun no estan activas en este dispositivo.",
      );
      return;
    }

    setPurchaseInFlightId(pack.id);

    try {
      const result = await purchasePack(pack.id);

      if (result.cancelled) {
        void playSfx("cancel");
        return;
      }

      if (!result.success) {
        void playSfx("error");
        Alert.alert(
          "No fue posible completar la compra",
          "Revisa que el producto este activo en tienda y en RevenueCat.",
        );
        return;
      }

      applyPackageRewards(pack);
    } catch {
      void playSfx("error");
      Alert.alert(
        "No fue posible completar la compra",
        "Intenta de nuevo en unos segundos.",
      );
    } finally {
      setPurchaseInFlightId(null);
    }
  };

  const handleRemoveAds = async () => {
    if (economy.adsRemoved || purchaseInFlightId) return;

    if (!iapEnabled) {
      if (__DEV__) {
        applyRemoveAdsPurchase(true);
        return;
      }

      void playSfx("error");
      Alert.alert(
        "Compra no disponible",
        "Quitar anuncios aun no esta activo en este dispositivo.",
      );
      return;
    }

    setPurchaseInFlightId("removeAds");

    try {
      const result = await purchaseRemoveAds();

      if (result.cancelled) {
        void playSfx("cancel");
        return;
      }

      if (!result.success) {
        void playSfx("error");
        Alert.alert(
          "No fue posible quitar anuncios",
          "Revisa que el producto este activo en tienda y en RevenueCat.",
        );
        return;
      }

      applyRemoveAdsPurchase();
    } catch {
      void playSfx("error");
      Alert.alert(
        "No fue posible quitar anuncios",
        "Intenta de nuevo en unos segundos.",
      );
    } finally {
      setPurchaseInFlightId(null);
    }
  };

  if (!isBootReady) {
    return <AppLoader subtitle="Cargando niveles, progreso y recompensas..." />;
  }

  const renderMenuModal = () => {
    return (
      <>
        <Text style={styles.modalTitle}>Menu del juego</Text>
        <Text style={styles.modalSubtitle}>Atajos para tu partida</Text>

        <Pressable
          style={styles.modalPrimaryButton}
          onPress={() => {
            if (!onLogout) {
              setCurrentLevelIndex(0);
              closeModal();
              void playSfx("tap");
              return;
            }

            if (Platform.OS === "web") {
              closeModal();
              void onLogout();
              return;
            }

            Alert.alert(
              "Ir al inicio",
              "Volveras a la pantalla de acceso para elegir Google, Facebook, invitado o correo.",
              [
                {
                  text: "Cancelar",
                  style: "cancel",
                },
                {
                  text: "Ir al inicio",
                  style: "destructive",
                  onPress: () => {
                    closeModal();
                    void onLogout();
                  },
                },
              ],
            );
          }}
        >
          <Text style={styles.modalPrimaryButtonText}>Ir al inicio</Text>
        </Pressable>

        <Pressable
          style={[
            styles.modalSecondaryButton,
            currentLevelIndex === 0 && styles.modalButtonDisabled,
          ]}
          onPress={() => {
            setCurrentLevelIndex((prev) => Math.max(0, prev - 1));
            closeModal();
            void playSfx("tap");
          }}
          disabled={currentLevelIndex === 0}
        >
          <Text style={styles.modalSecondaryButtonText}>
            Ir al nivel anterior
          </Text>
        </Pressable>

        <Pressable
          style={styles.modalSecondaryButton}
          onPress={handleOpenProfile}
        >
          <Text style={styles.modalSecondaryButtonText}>Abrir perfil</Text>
        </Pressable>

        <Pressable
          style={styles.modalSecondaryButton}
          onPress={() => openModal("store")}
        >
          <Text style={styles.modalSecondaryButtonText}>Abrir tienda</Text>
        </Pressable>

        {onLogout && (
          <Pressable
            style={[styles.modalSecondaryButton, styles.modalDangerButton]}
            onPress={handleLogout}
          >
            <Text style={styles.modalSecondaryButtonText}>Cerrar sesion</Text>
          </Pressable>
        )}
      </>
    );
  };

  const renderProfileModal = () => {
    return (
      <ScrollView
        style={styles.modalScroll}
        contentContainerStyle={styles.modalScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.modalTitle}>Perfil del jugador</Text>
        <Text style={styles.modalSubtitle}>Como quieres que te llamemos?</Text>

        <TextInput
          value={draftName}
          onChangeText={setDraftName}
          placeholder="Escribe tu nombre"
          placeholderTextColor="#64748b"
          style={styles.nameInput}
        />

        <Text style={styles.sectionTitle}>Elige tu avatar</Text>
        <View style={styles.avatarGrid}>
          {AVATARS.map((avatar) => {
            const active = draftAvatarId === avatar.id;
            return (
              <Pressable
                key={avatar.id}
                style={[
                  styles.avatarOption,
                  active && styles.avatarOptionActive,
                ]}
                onPress={() => {
                  setDraftAvatarId(avatar.id);
                  void playSfx("tap");
                }}
              >
                <Text style={styles.avatarEmoji}>{avatar.emoji}</Text>
                <Text style={styles.avatarLabel}>{avatar.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={styles.modalPrimaryButton}
          onPress={handleSaveProfile}
        >
          <Text style={styles.modalPrimaryButtonText}>Guardar</Text>
        </Pressable>

        {onLogout && (
          <Pressable
            style={[styles.modalSecondaryButton, styles.modalDangerButton]}
            onPress={handleLogout}
          >
            <Text style={styles.modalSecondaryButtonText}>Cerrar sesion</Text>
          </Pressable>
        )}
      </ScrollView>
    );
  };

  const renderRewardModal = () => {
    return (
      <>
        <Text style={styles.modalTitle}>Recompensa diaria</Text>
        <Text style={styles.modalSubtitle}>
          Dias jugados seguidos: {dailyReward.streak}
        </Text>

        <View style={styles.milestoneRow}>
          {DAILY_MILESTONES.map((day) => {
            const reached = dailyReward.streak >= day;
            return (
              <View key={day} style={styles.milestoneItem}>
                <View
                  style={[
                    styles.milestoneBadge,
                    reached && styles.milestoneBadgeReached,
                  ]}
                >
                  <Text
                    style={[
                      styles.milestoneBadgeText,
                      reached && styles.milestoneBadgeTextReached,
                    ]}
                  >
                    {day}
                  </Text>
                </View>
                <Text style={styles.milestoneLabel}>Dia {day}</Text>
              </View>
            );
          })}
        </View>

        {dailyRewardClaimable ? (
          <Pressable
            style={styles.modalPrimaryButton}
            onPress={handleClaimDailyReward}
          >
            <Text style={styles.modalPrimaryButtonText}>
              Reclamar +10 monedas
            </Text>
          </Pressable>
        ) : (
          <View style={styles.modalInfoBox}>
            <Text style={styles.modalInfoText}>
              La recompensa de hoy ya fue reclamada.
            </Text>
            <Text style={styles.modalInfoAccent}>
              Proxima recompensa en {nextDailyRewardCountdown}
            </Text>
          </View>
        )}
      </>
    );
  };

  const renderRaceModal = () => {
    const ratio = Math.min(1, raceProgressCount / 3);

    return (
      <>
        <Text style={styles.modalTitle}>Carrera diaria</Text>
        <Text style={styles.modalSubtitle}>
          Supera 3 niveles para ganar una pista de viento.
        </Text>

        <View style={styles.progressBlock}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${ratio * 100}%` }]} />
          </View>
          <Text style={styles.progressLegend}>
            {raceProgressCount}/3 niveles
          </Text>
        </View>

        {raceClaimable ? (
          <Pressable
            style={styles.modalPrimaryButton}
            onPress={handleClaimRaceReward}
          >
            <Text style={styles.modalPrimaryButtonText}>
              Reclamar pista de viento
            </Text>
          </Pressable>
        ) : (
          <View style={styles.modalInfoBox}>
            <Text style={styles.modalInfoText}>Progreso del dia en curso.</Text>
            <Text style={styles.modalInfoAccent}>
              Reinicio en {nextDailyRaceCountdown}
            </Text>
          </View>
        )}
      </>
    );
  };

  const renderVideoModal = () => {
    return (
      <>
        <Text style={styles.modalTitle}>Monedas gratis</Text>
        <Text style={styles.modalSubtitle}>
          Mira un video promocional y gana +25 monedas.
        </Text>

        <View style={styles.videoRewardBox}>
          <Text style={styles.videoRewardValue}>+25</Text>
          <Text style={styles.videoRewardLabel}>MONEDAS</Text>
        </View>

        <Pressable
          style={[
            styles.modalPrimaryButton,
            (!videoRewardClaimable ||
              videoRewardInFlight ||
              !rewardedAdsEnabled) &&
              styles.modalButtonDisabled,
          ]}
          onPress={() => {
            void handleWatchVideoReward();
          }}
          disabled={
            !videoRewardClaimable || videoRewardInFlight || !rewardedAdsEnabled
          }
        >
          <Text style={styles.modalPrimaryButtonText}>
            {videoRewardInFlight
              ? "Mostrando anuncio..."
              : !videoRewardClaimable
                ? `Disponible en ${formatCountdown(economy.videoReadyAt - nowMs)}`
                : rewardedAdsEnabled
                  ? "Ver anuncio recompensado"
                  : "Video no disponible"}
          </Text>
        </Pressable>

        <Text style={styles.modalCaption}>{videoRewardCaption}</Text>
      </>
    );
  };

  const renderStoreModal = () => {
    return (
      <>
        <Text style={styles.modalTitle}>Tienda</Text>
        <Text style={styles.modalSubtitle}>
          Paquetes y promociones de temporada
        </Text>

        <View style={styles.resourceRow}>
          <View style={styles.resourcePill}>
            <Text style={styles.resourcePillIcon}>🪙</Text>
            <Text style={styles.resourcePillText}>{economy.coins}</Text>
          </View>
          <View style={styles.resourcePill}>
            <Text style={styles.resourcePillIcon}>💡</Text>
            <Text style={styles.resourcePillText}>{economy.hints}</Text>
          </View>
          <View style={styles.resourcePill}>
            <Text style={styles.resourcePillIcon}>🌬️</Text>
            <Text style={styles.resourcePillText}>{economy.windHints}</Text>
          </View>
        </View>

        <Pressable
          style={[
            styles.storePromoCard,
            (economy.adsRemoved ||
              purchaseInFlightId !== null ||
              !iapEnabled) &&
              styles.storePromoCardDisabled,
          ]}
          onPress={handleRemoveAds}
          disabled={
            economy.adsRemoved || purchaseInFlightId !== null || !iapEnabled
          }
        >
          <Text style={styles.storePromoTitle}>
            {economy.adsRemoved ? "Anuncios desactivados" : "Quitar anuncios"}
          </Text>
          <Text style={styles.storePromoPrice}>
            {purchaseInFlightId === "removeAds"
              ? "Procesando..."
              : storePrices.removeAds || "US$6.28"}
          </Text>
        </Pressable>

        {iapMessage ? (
          <Text style={styles.modalCaption}>{iapMessage}</Text>
        ) : null}

        <ScrollView
          style={styles.storeList}
          showsVerticalScrollIndicator={false}
        >
          {STORE_PACKAGES.map((pack) => (
            <View key={pack.id} style={styles.storePackCard}>
              <View style={styles.storePackHeader}>
                <Text style={styles.storePackTitle}>{pack.title}</Text>
                <Text style={styles.storePackBadge}>{pack.badge}</Text>
              </View>

              <Text style={styles.storePackMeta}>
                {pack.coins} monedas · {pack.hints} focos · {pack.windHints}{" "}
                vientos
              </Text>

              <Pressable
                style={[
                  styles.storeBuyButton,
                  (purchaseInFlightId !== null || !iapEnabled) &&
                    styles.modalButtonDisabled,
                ]}
                onPress={() => {
                  void handleBuyPackage(pack);
                }}
                disabled={purchaseInFlightId !== null || !iapEnabled}
              >
                <Text style={styles.storeBuyButtonText}>
                  {purchaseInFlightId === pack.id
                    ? "Procesando..."
                    : !iapEnabled
                      ? "No disponible"
                      : storePrices[pack.id] || pack.price}
                </Text>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      </>
    );
  };

  return (
    <ScreenShell>
      <ScrollView
        contentContainerStyle={[
          styles.screenScrollContent,
          useCompactLayout && styles.screenScrollContentCompact,
        ]}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!gridDragging}
      >
        <View
          style={[
            styles.container,
            useCompactLayout && styles.containerCompact,
            { width: contentWidth },
          ]}
        >
          <View
            style={[
              styles.topHudCard,
              useCompactLayout && styles.topHudCardCompact,
            ]}
          >
            <View style={styles.topHudRow}>
              <View style={styles.topHudLeft}>
                <View style={styles.iconCircleButton}>
                  <Pressable
                    style={styles.circleButtonInner}
                    onPress={() => {
                      if (currentLevelIndex === 0) return;
                      setCurrentLevelIndex((prev) => Math.max(0, prev - 1));
                      void playSfx("tap");
                    }}
                  >
                    <SafeIcon name="arrow-back" size={18} color="#e2e8f0" />
                  </Pressable>
                </View>

                <View style={styles.iconCircleButton}>
                  <Pressable
                    style={styles.circleButtonInner}
                    onPress={() => openModal("menu")}
                  >
                    <SafeIcon name="menu" size={18} color="#e2e8f0" />
                  </Pressable>
                </View>
              </View>

              <Text style={styles.topHudLevelText}>Nivel {level.id}</Text>

              <View style={styles.topHudRight}>
                <View style={styles.coinsPill}>
                  <Text style={styles.coinsPillIcon}>🪙</Text>
                  <Text style={styles.coinsPillValue}>{economy.coins}</Text>
                </View>

                <View style={styles.shopCircleButton}>
                  <Pressable
                    style={styles.circleButtonInner}
                    onPress={() => openModal("store")}
                  >
                    <SafeIcon name="cart" size={18} color="#dbeafe" />
                  </Pressable>
                </View>
              </View>
            </View>

            <Text style={styles.solveRateText}>{communitySolveRateLabel}</Text>
          </View>

          <View
            style={[
              styles.brandRow,
              useCompactLayout && styles.brandRowCompact,
            ]}
          >
            <View style={styles.brandTitleRow}>
              <Image source={APP_LOGO} style={styles.brandLogo} />
              <Text
                style={[
                  styles.gameTitle,
                  isCompactWidth && styles.gameTitleCompact,
                ]}
              >
                Palabra Viva
              </Text>
            </View>

            <Pressable style={styles.profileChip} onPress={handleOpenProfile}>
              <Text style={styles.profileChipEmoji}>
                {getAvatarEmoji(profile.avatarId)}
              </Text>
              <Text style={styles.profileChipName}>{profile.name}</Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={[
              styles.levelSelector,
              useCompactLayout && styles.levelSelectorCompact,
            ]}
            contentContainerStyle={styles.levelSelectorContent}
          >
            {levels.map((item, idx) => {
              const unlocked = idx <= maxUnlockedLevel;
              const active = idx === currentLevelIndex;

              return (
                <Pressable
                  key={item.id}
                  disabled={!unlocked}
                  onPress={() => handleLevelSelect(idx)}
                  style={[
                    styles.levelChip,
                    unlocked
                      ? styles.levelChipUnlocked
                      : styles.levelChipLocked,
                    active && styles.levelChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.levelChipText,
                      !unlocked && styles.levelChipTextLocked,
                    ]}
                  >
                    {unlocked ? `N${item.id}` : `B${item.id}`}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View
            style={[
              styles.headerRow,
              isCompactWidth && styles.headerRowCompact,
            ]}
          >
            <Text
              style={[
                styles.levelText,
                isCompactWidth && styles.levelTextCompact,
              ]}
            >
              Nivel {level.id}/{totalLevels}: {level.title}
            </Text>
            <Text style={styles.progressText}>
              {foundCount}/{total}
            </Text>
          </View>

          <View
            style={[
              styles.progressBarTrack,
              useCompactLayout && styles.progressBarTrackCompact,
            ]}
          >
            <View
              style={[
                styles.progressBarFill,
                { width: `${progressRatio * 100}%` },
              ]}
            />
          </View>

          <View
            style={[
              styles.wordsPanel,
              useCompactLayout && styles.wordsPanelCompact,
            ]}
          >
            <View
              style={[
                styles.panelHeaderBlue,
                useCompactLayout && styles.panelHeaderBlueCompact,
              ]}
            >
              <Text style={styles.panelHeaderText}>PALABRAS DEL NIVEL</Text>
            </View>

            <ScrollView
              style={[
                styles.wordsScroll,
                useCompactLayout && styles.wordsScrollCompact,
              ]}
              contentContainerStyle={styles.wordsTopContainer}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              {level.words.map((word) => {
                const found = foundWords.includes(word);
                return (
                  <View
                    key={word}
                    style={[styles.wordChip, found && styles.wordChipFound]}
                  >
                    <Text
                      style={[styles.wordText, found && styles.wordTextFound]}
                    >
                      {word}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
          </View>

          <View
            style={[
              styles.gridPanel,
              useCompactLayout && styles.gridPanelCompact,
            ]}
          >
            <WordGrid
              key={level.id}
              grid={level.grid}
              foundCellKeys={foundCellKeys}
              lastFoundCellKeys={lastFoundCellKeys}
              shakeKey={shakeKey}
              onWordSelected={handleWordSelected}
              availableWidth={gridAvailableWidth}
              onDraggingChange={setGridDragging}
            />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.bottomActionsScroll}
            contentContainerStyle={[
              styles.bottomActionsRow,
              useCompactLayout && styles.bottomActionsRowCompact,
            ]}
          >
            <Pressable
              style={[
                styles.quickActionButton,
                useCompactLayout && styles.quickActionButtonCompact,
              ]}
              onPress={() => openModal("reward")}
            >
              <SafeIcon name="gift" size={16} color="#dbeafe" />
              <Text
                style={[
                  styles.quickActionText,
                  useCompactLayout && styles.quickActionTextCompact,
                ]}
              >
                Diaria
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.quickActionButton,
                useCompactLayout && styles.quickActionButtonCompact,
              ]}
              onPress={() => openModal("race")}
            >
              <SafeIcon name="speedometer" size={16} color="#dbeafe" />
              <Text
                style={[
                  styles.quickActionText,
                  useCompactLayout && styles.quickActionTextCompact,
                ]}
              >
                Carrera
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.quickActionButton,
                useCompactLayout && styles.quickActionButtonCompact,
              ]}
              onPress={() => openModal("video")}
            >
              <SafeIcon name="play-circle" size={16} color="#dbeafe" />
              <Text
                style={[
                  styles.quickActionText,
                  useCompactLayout && styles.quickActionTextCompact,
                ]}
              >
                Video +25
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.quickActionButton,
                useCompactLayout && styles.quickActionButtonCompact,
              ]}
              onPress={handleOpenProfile}
            >
              <SafeIcon name="person" size={16} color="#dbeafe" />
              <Text
                style={[
                  styles.quickActionText,
                  useCompactLayout && styles.quickActionTextCompact,
                ]}
              >
                Perfil
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.quickActionButton,
                useCompactLayout && styles.quickActionButtonCompact,
              ]}
              onPress={() => openModal("store")}
            >
              <SafeIcon name="cart" size={16} color="#dbeafe" />
              <Text
                style={[
                  styles.quickActionText,
                  useCompactLayout && styles.quickActionTextCompact,
                ]}
              >
                Tienda
              </Text>
            </Pressable>
          </ScrollView>

          {!economy.adsRemoved && bannerAdsEnabled && (
            <View
              style={[
                styles.adBannerCard,
                useCompactLayout && styles.adBannerCardCompact,
              ]}
            >
              <MonetizationBanner visible={bannerAdsEnabled} />
            </View>
          )}

          {Platform.OS === "web" &&
            !economy.adsRemoved &&
            ADSENSE_GAME_SLOT && (
              <View style={styles.adSenseCard}>
                <AdSenseSlot slot={ADSENSE_GAME_SLOT} />
              </View>
            )}

          {!economy.adsRemoved &&
            (useCompactLayout ? (
              <Pressable
                style={styles.promoMiniButton}
                onPress={() => openModal("store")}
              >
                <Text style={styles.promoMiniButtonText}>
                  PROMO: Ver tienda
                </Text>
              </Pressable>
            ) : (
              <View style={styles.promoStrip}>
                <Text style={styles.promoStripLabel}>PROMOCION</Text>
                <Text style={styles.promoStripText}>
                  Activa No Ads y mejora tus recompensas.
                </Text>
                <Pressable
                  style={styles.promoStripButton}
                  onPress={() => openModal("store")}
                >
                  <Text style={styles.promoStripButtonText}>Ver tienda</Text>
                </Pressable>
              </View>
            ))}
        </View>

        {showVictoryScreen && (
          <View style={styles.victoryOverlay}>
            <View style={styles.victoryCard}>
              <Text style={styles.victoryBadge}>COMPLETADO</Text>
              <Text style={styles.victoryTitle}>Ruta finalizada</Text>
              <Text style={styles.victoryMessage}>{level.finalMessage}</Text>

              <View style={styles.victoryStatsRow}>
                <View style={styles.victoryStatItem}>
                  <Text style={styles.victoryStatValue}>{totalLevels}</Text>
                  <Text style={styles.victoryStatLabel}>Niveles</Text>
                </View>
                <View style={styles.victoryStatItem}>
                  <Text style={styles.victoryStatValue}>
                    {levels.reduce((acc, lvl) => acc + lvl.words.length, 0)}
                  </Text>
                  <Text style={styles.victoryStatLabel}>Palabras</Text>
                </View>
              </View>

              <View style={styles.victoryActionsRow}>
                <Pressable
                  style={[styles.victoryButton, styles.victoryButtonGhost]}
                  onPress={() => {
                    setShowVictoryScreen(false);
                    setCurrentLevelIndex(totalLevels - 1);
                    void playSfx("tap");
                  }}
                >
                  <Text
                    style={[
                      styles.victoryButtonText,
                      styles.victoryButtonTextGhost,
                    ]}
                  >
                    Nivel final
                  </Text>
                </Pressable>

                <Pressable
                  style={[styles.victoryButton, styles.victoryButtonPrimary]}
                  onPress={() => {
                    setShowVictoryScreen(false);
                    setCurrentLevelIndex(0);
                    void playSfx("tap");
                  }}
                >
                  <Text style={styles.victoryButtonText}>Jugar de nuevo</Text>
                </Pressable>
              </View>

              {showVictoryResetAction && (
                <Pressable
                  style={styles.victoryResetProgressButton}
                  onPress={handleResetProgress}
                >
                  <Text style={styles.victoryResetProgressText}>
                    Reiniciar progreso guardado
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        )}

        {autoAdvanceNotice && (
          <View style={styles.advanceToast}>
            <Text style={styles.advanceToastTitle}>Nivel completado</Text>
            <Text style={styles.advanceToastText}>{autoAdvanceNotice}</Text>
            <Text style={styles.advanceToastHint}>Pasando al siguiente...</Text>
          </View>
        )}
      </ScrollView>

      <Confetti active={showConfetti} width={width} />

      <Modal
        visible={activeModal !== null}
        transparent
        animationType="fade"
        onRequestClose={closeModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Pressable style={styles.modalCloseButton} onPress={closeModal}>
              <SafeIcon name="close" size={18} color="#334155" />
            </Pressable>

            {activeModal === "profile" && renderProfileModal()}
            {activeModal === "menu" && renderMenuModal()}
            {activeModal === "reward" && renderRewardModal()}
            {activeModal === "race" && renderRaceModal()}
            {activeModal === "video" && renderVideoModal()}
            {activeModal === "store" && renderStoreModal()}
          </View>
        </View>
      </Modal>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    backgroundColor: "#1d4ed8",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingLogo: {
    width: 104,
    height: 104,
    borderRadius: 20,
  },
  loadingText: {
    marginTop: 14,
    color: "#eff6ff",
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  loadingSpinner: {
    marginTop: 14,
  },
  screenBackground: {
    flex: 1,
    backgroundColor: "#020617",
    overflow: "hidden",
  },
  backgroundGlow: {
    position: "absolute",
    borderRadius: 999,
  },
  backgroundGlowTop: {
    top: -180,
    left: -70,
    width: 430,
    height: 430,
    backgroundColor: "rgba(30, 64, 175, 0.52)",
  },
  backgroundGlowCenter: {
    top: "22%",
    right: -120,
    width: 360,
    height: 360,
    backgroundColor: "rgba(56, 189, 248, 0.24)",
  },
  backgroundGlowBottom: {
    bottom: -190,
    left: "10%",
    width: 440,
    height: 440,
    backgroundColor: "rgba(59, 130, 246, 0.24)",
  },
  backgroundAccent: {
    position: "absolute",
    width: 1,
    backgroundColor: "rgba(226, 232, 240, 0.08)",
  },
  backgroundAccentLeft: {
    top: -80,
    bottom: -80,
    left: "18%",
    transform: [{ rotate: "-24deg" }],
  },
  backgroundAccentRight: {
    top: -90,
    bottom: -90,
    right: "15%",
    transform: [{ rotate: "14deg" }],
  },
  screenOverlay: {
    flex: 1,
    backgroundColor: "rgba(2, 10, 30, 0.72)",
  },
  screenScrollContent: {
    flexGrow: 1,
    alignItems: "center",
    paddingVertical: 12,
    paddingBottom: 26,
  },
  screenScrollContentCompact: {
    paddingVertical: 8,
    paddingBottom: 16,
  },
  container: {
    flexGrow: 1,
    padding: 14,
  },
  containerCompact: {
    padding: 10,
  },
  topHudCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(191, 219, 254, 0.3)",
    backgroundColor: "rgba(7, 26, 62, 0.82)",
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginBottom: 10,
  },
  topHudCardCompact: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    marginBottom: 8,
  },
  topHudRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  topHudLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  topHudRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconCircleButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(37, 99, 235, 0.45)",
    borderWidth: 1,
    borderColor: "rgba(191, 219, 254, 0.35)",
    overflow: "hidden",
  },
  shopCircleButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1d4ed8",
    borderWidth: 1,
    borderColor: "#60a5fa",
    overflow: "hidden",
  },
  circleButtonInner: {
    width: "100%" as unknown as number,
    height: "100%" as unknown as number,
    alignItems: "center",
    justifyContent: "center",
  },
  topHudLevelText: {
    color: "#eff6ff",
    fontSize: 21,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  coinsPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    backgroundColor: "rgba(2, 6, 23, 0.76)",
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.35)",
    paddingLeft: 10,
    paddingRight: 12,
    paddingVertical: 6,
  },
  coinsPillIcon: {
    marginRight: 6,
    fontSize: 14,
  },
  coinsPillValue: {
    color: "#e2e8f0",
    fontSize: 14,
    fontWeight: "900",
  },
  solveRateText: {
    marginTop: 8,
    textAlign: "center",
    color: "#bfdbfe",
    fontSize: 13,
    fontWeight: "700",
  },
  brandRow: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  brandRowCompact: {
    marginBottom: 8,
  },
  brandTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  brandLogo: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  gameTitle: {
    marginLeft: 8,
    fontSize: 28,
    fontWeight: "900",
    color: "#f8fafc",
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  gameTitleCompact: {
    fontSize: 24,
  },
  profileChip: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    backgroundColor: "rgba(37, 99, 235, 0.45)",
    borderWidth: 1,
    borderColor: "rgba(191, 219, 254, 0.35)",
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  profileChipEmoji: {
    fontSize: 14,
    marginRight: 4,
  },
  profileChipName: {
    color: "#e2e8f0",
    fontSize: 12,
    fontWeight: "800",
    maxWidth: 92,
  },
  levelSelector: {
    maxHeight: 48,
    marginBottom: 10,
    borderRadius: 999,
    backgroundColor: "rgba(15, 23, 42, 0.78)",
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.3)",
  },
  levelSelectorCompact: {
    maxHeight: 44,
    marginBottom: 8,
  },
  levelSelectorContent: {
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  levelChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    marginRight: 8,
    borderWidth: 1,
  },
  levelChipUnlocked: {
    backgroundColor: "rgba(59, 130, 246, 0.22)",
    borderColor: "#60a5fa",
  },
  levelChipLocked: {
    backgroundColor: "rgba(100, 116, 139, 0.2)",
    borderColor: "rgba(148, 163, 184, 0.4)",
  },
  levelChipActive: {
    backgroundColor: "#2563eb",
    borderColor: "#1e40af",
  },
  levelChipText: {
    fontSize: 12,
    fontWeight: "900",
    color: "#dbeafe",
  },
  levelChipTextLocked: {
    color: "#cbd5e1",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 8,
    borderRadius: 14,
    backgroundColor: "rgba(15, 23, 42, 0.82)",
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.3)",
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  headerRowCompact: {
    alignItems: "flex-start",
    gap: 8,
  },
  levelText: {
    flex: 1,
    color: "#f8fafc",
    fontSize: 14,
    fontWeight: "800",
  },
  levelTextCompact: {
    fontSize: 13,
  },
  progressText: {
    fontSize: 14,
    fontWeight: "900",
    color: "#93c5fd",
  },
  progressBarTrack: {
    height: 11,
    borderRadius: 999,
    backgroundColor: "rgba(2, 6, 23, 0.74)",
    overflow: "hidden",
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.25)",
  },
  progressBarTrackCompact: {
    height: 9,
    marginBottom: 8,
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: "#3b82f6",
  },
  wordsPanel: {
    borderRadius: 16,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    borderWidth: 1,
    borderColor: "rgba(219, 234, 254, 0.92)",
    overflow: "hidden",
    marginBottom: 10,
  },
  wordsPanelCompact: {
    marginBottom: 8,
  },
  panelHeaderBlue: {
    backgroundColor: "#2563eb",
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  panelHeaderBlueCompact: {
    paddingVertical: 7,
  },
  panelHeaderText: {
    color: "#f8fafc",
    textAlign: "center",
    fontWeight: "900",
    letterSpacing: 0.7,
    fontSize: 14,
  },
  wordsTopContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    paddingHorizontal: 6,
    paddingTop: 8,
    paddingBottom: 10,
  },
  wordsScroll: {
    maxHeight: 150,
  },
  wordsScrollCompact: {
    maxHeight: 110,
  },
  wordChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#bfd3e6",
    margin: 4,
    backgroundColor: "#f8fafc",
  },
  wordChipFound: {
    backgroundColor: "#1d4ed8",
    borderColor: "#1e40af",
  },
  wordText: {
    fontSize: 13,
    color: "#0b1324",
    fontWeight: "800",
  },
  wordTextFound: {
    color: "#ffffff",
    textDecorationLine: "line-through",
  },
  gridPanel: {
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    borderWidth: 1,
    borderColor: "rgba(219, 234, 254, 0.92)",
    paddingHorizontal: 6,
    paddingBottom: 10,
    overflow: "hidden",
  },
  gridPanelCompact: {
    borderRadius: 16,
    paddingHorizontal: 4,
    paddingBottom: 8,
  },
  bottomActionsScroll: {
    marginTop: 8,
    marginBottom: 8,
  },
  bottomActionsRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    paddingRight: 2,
  },
  bottomActionsRowCompact: {
    gap: 6,
  },
  quickActionButton: {
    minWidth: 96,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.38)",
    backgroundColor: "rgba(15, 23, 42, 0.82)",
    paddingVertical: 9,
    paddingHorizontal: 8,
  },
  quickActionButtonCompact: {
    minWidth: 90,
    paddingVertical: 8,
    paddingHorizontal: 7,
  },
  quickActionText: {
    color: "#dbeafe",
    fontSize: 12,
    fontWeight: "900",
  },
  quickActionTextCompact: {
    fontSize: 11,
  },
  adBannerCard: {
    width: "100%",
    minHeight: 54,
    marginTop: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  adBannerCardCompact: {
    minHeight: 44,
    marginTop: 0,
  },
  adSenseCard: {
    width: "100%",
    marginTop: 2,
    marginBottom: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(96, 165, 250, 0.35)",
    backgroundColor: "rgba(15, 23, 42, 0.74)",
    paddingHorizontal: 8,
    paddingVertical: 8,
    overflow: "hidden",
  },
  promoStrip: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(96, 165, 250, 0.45)",
    backgroundColor: "rgba(15, 23, 42, 0.86)",
    padding: 12,
    marginTop: 2,
    alignItems: "center",
  },
  promoStripLabel: {
    color: "#60a5fa",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.4,
    textAlign: "center",
  },
  promoStripText: {
    marginTop: 4,
    color: "#dbeafe",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  promoStripButton: {
    marginTop: 8,
    borderRadius: 10,
    backgroundColor: "#2563eb",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  promoStripButtonText: {
    color: "#eff6ff",
    fontSize: 12,
    fontWeight: "900",
  },
  promoMiniButton: {
    marginTop: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(96, 165, 250, 0.45)",
    backgroundColor: "rgba(15, 23, 42, 0.86)",
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: "center",
  },
  promoMiniButtonText: {
    color: "#dbeafe",
    fontSize: 11,
    fontWeight: "900",
  },
  advanceToast: {
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.45)",
    backgroundColor: "rgba(8, 47, 124, 0.9)",
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  advanceToastTitle: {
    color: "#dbeafe",
    fontSize: 16,
    fontWeight: "900",
  },
  advanceToastText: {
    marginTop: 4,
    color: "#eff6ff",
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
  },
  advanceToastHint: {
    marginTop: 5,
    color: "#93c5fd",
    fontSize: 12,
    fontWeight: "800",
  },
  modalBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(2, 6, 23, 0.74)",
    padding: 18,
  },
  modalCard: {
    width: "100%",
    maxWidth: 430,
    maxHeight: "88%",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    backgroundColor: "#f8fafc",
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  modalScroll: {
    flexGrow: 0,
  },
  modalScrollContent: {
    paddingBottom: 8,
  },
  modalCloseButton: {
    position: "absolute",
    right: 10,
    top: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e2e8f0",
    zIndex: 3,
  },
  modalTitle: {
    marginTop: 4,
    textAlign: "center",
    color: "#0f172a",
    fontSize: 28,
    fontWeight: "900",
  },
  modalSubtitle: {
    marginTop: 8,
    textAlign: "center",
    color: "#334155",
    fontSize: 16,
    fontWeight: "700",
  },
  modalCaption: {
    marginTop: 8,
    textAlign: "center",
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
  sectionTitle: {
    marginTop: 14,
    marginBottom: 8,
    color: "#1e3a8a",
    fontSize: 15,
    fontWeight: "900",
  },
  nameInput: {
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    backgroundColor: "#eff6ff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#0f172a",
    fontSize: 16,
    fontWeight: "700",
  },
  avatarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  avatarOption: {
    width: "48%",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    backgroundColor: "#eff6ff",
    alignItems: "center",
    paddingVertical: 10,
  },
  avatarOptionActive: {
    borderColor: "#1d4ed8",
    backgroundColor: "#dbeafe",
  },
  avatarEmoji: {
    fontSize: 24,
  },
  avatarLabel: {
    marginTop: 6,
    color: "#1e293b",
    fontSize: 12,
    fontWeight: "800",
  },
  modalPrimaryButton: {
    marginTop: 14,
    borderRadius: 12,
    backgroundColor: "#1d4ed8",
    borderWidth: 1,
    borderColor: "#1e40af",
    paddingVertical: 12,
    alignItems: "center",
  },
  modalPrimaryButtonText: {
    color: "#eff6ff",
    fontSize: 16,
    fontWeight: "900",
  },
  modalSecondaryButton: {
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
    paddingVertical: 12,
    alignItems: "center",
  },
  modalSecondaryButtonText: {
    color: "#334155",
    fontSize: 15,
    fontWeight: "900",
  },
  modalDangerButton: {
    borderColor: "#fca5a5",
    backgroundColor: "#fff1f2",
  },
  modalButtonDisabled: {
    opacity: 0.45,
  },
  milestoneRow: {
    marginTop: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  milestoneItem: {
    alignItems: "center",
  },
  milestoneBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  milestoneBadgeReached: {
    borderColor: "#1e40af",
    backgroundColor: "#1d4ed8",
  },
  milestoneBadgeText: {
    color: "#475569",
    fontSize: 18,
    fontWeight: "900",
  },
  milestoneBadgeTextReached: {
    color: "#eff6ff",
  },
  milestoneLabel: {
    marginTop: 6,
    color: "#475569",
    fontSize: 12,
    fontWeight: "700",
  },
  modalInfoBox: {
    marginTop: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    backgroundColor: "#eff6ff",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modalInfoText: {
    color: "#334155",
    textAlign: "center",
    fontSize: 14,
    fontWeight: "700",
  },
  modalInfoAccent: {
    marginTop: 5,
    color: "#1e40af",
    textAlign: "center",
    fontSize: 13,
    fontWeight: "900",
  },
  progressBlock: {
    marginTop: 14,
  },
  progressTrack: {
    height: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#93c5fd",
    backgroundColor: "#cbd5e1",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#2563eb",
  },
  progressLegend: {
    marginTop: 8,
    textAlign: "center",
    color: "#1e293b",
    fontSize: 14,
    fontWeight: "900",
  },
  videoRewardBox: {
    marginTop: 16,
    borderRadius: 14,
    backgroundColor: "#dbeafe",
    borderWidth: 1,
    borderColor: "#93c5fd",
    alignItems: "center",
    paddingVertical: 16,
  },
  videoRewardValue: {
    color: "#1e40af",
    fontSize: 38,
    fontWeight: "900",
  },
  videoRewardLabel: {
    marginTop: 2,
    color: "#334155",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  resourceRow: {
    marginTop: 10,
    marginBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  resourcePill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    backgroundColor: "#eff6ff",
    paddingVertical: 8,
  },
  resourcePillIcon: {
    marginRight: 5,
    fontSize: 14,
  },
  resourcePillText: {
    color: "#1e293b",
    fontSize: 13,
    fontWeight: "900",
  },
  storePromoCard: {
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#1d4ed8",
    backgroundColor: "#dbeafe",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  storePromoCardDisabled: {
    opacity: 0.55,
  },
  storePromoTitle: {
    color: "#1e3a8a",
    fontSize: 18,
    fontWeight: "900",
  },
  storePromoPrice: {
    color: "#1d4ed8",
    fontSize: 24,
    fontWeight: "900",
  },
  storeList: {
    marginTop: 12,
    maxHeight: 290,
  },
  storePackCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#93c5fd",
    backgroundColor: "#f8fbff",
    padding: 10,
    marginBottom: 8,
  },
  storePackHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
  },
  storePackTitle: {
    color: "#1e3a8a",
    fontSize: 18,
    fontWeight: "900",
  },
  storePackBadge: {
    color: "#ef4444",
    fontSize: 12,
    fontWeight: "900",
  },
  storePackMeta: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
  },
  storeBuyButton: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#1e40af",
    backgroundColor: "#2563eb",
    paddingVertical: 9,
    alignItems: "center",
  },
  storeBuyButtonText: {
    color: "#eff6ff",
    fontSize: 16,
    fontWeight: "900",
  },
  victoryOverlay: {
    position: "absolute",
    inset: 0,
    backgroundColor: "rgba(2, 6, 23, 0.86)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  victoryCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 20,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  victoryBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "#dbeafe",
    color: "#1e40af",
    fontWeight: "900",
    fontSize: 11,
    marginBottom: 10,
  },
  victoryTitle: {
    fontSize: 24,
    fontWeight: "900",
    color: "#0f172a",
  },
  victoryMessage: {
    marginTop: 10,
    marginBottom: 14,
    color: "#334155",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  victoryStatsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 14,
  },
  victoryStatItem: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    alignItems: "center",
  },
  victoryStatValue: {
    fontSize: 20,
    fontWeight: "900",
    color: "#1e3a8a",
  },
  victoryStatLabel: {
    fontSize: 12,
    color: "#1d4ed8",
    fontWeight: "700",
  },
  victoryActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
  },
  victoryButton: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
    borderWidth: 1,
  },
  victoryButtonGhost: {
    borderColor: "#94a3b8",
    backgroundColor: "#ffffff",
  },
  victoryButtonPrimary: {
    borderColor: "#1e40af",
    backgroundColor: "#2563eb",
  },
  victoryButtonText: {
    fontSize: 13,
    fontWeight: "900",
    color: "#ffffff",
  },
  victoryButtonTextGhost: {
    color: "#334155",
  },
  victoryResetProgressButton: {
    borderWidth: 1,
    borderColor: "#fca5a5",
    backgroundColor: "#fff1f2",
    borderRadius: 12,
    alignItems: "center",
    paddingVertical: 10,
  },
  victoryResetProgressText: {
    color: "#be123c",
    fontSize: 12,
    fontWeight: "900",
  },
});
