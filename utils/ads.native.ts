import { Platform } from "react-native";

type RewardedAdInstance = {
  addAdEventListener: (eventType: string, listener: () => void) => () => void;
  load: () => void;
  show: () => void;
};

type MobileAdsModule = {
  default?: () => { initialize: () => Promise<unknown> };
  AdEventType: { ERROR: string; CLOSED: string };
  RewardedAdEventType: { LOADED: string; EARNED_REWARD: string };
  RewardedAd: {
    createForAdRequest: (
      unitId: string,
      options: { requestNonPersonalizedAdsOnly: boolean },
    ) => RewardedAdInstance;
  };
};

export type AdsBootstrapResult = {
  enabled: boolean;
  rewardEnabled: boolean;
  bannerEnabled: boolean;
  message?: string;
};

export type RewardedWatchResult =
  | "rewarded"
  | "cancelled"
  | "not-ready"
  | "failed";

const REWARDED_ANDROID = process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID?.trim();
const REWARDED_IOS = process.env.EXPO_PUBLIC_ADMOB_REWARDED_IOS?.trim();
const BANNER_ANDROID = process.env.EXPO_PUBLIC_ADMOB_BANNER_ANDROID?.trim();
const BANNER_IOS = process.env.EXPO_PUBLIC_ADMOB_BANNER_IOS?.trim();
const ENABLE_REAL_ADS =
  process.env.EXPO_PUBLIC_ENABLE_REAL_ADS?.trim().toLowerCase() === "true";
const TEST_REWARDED_UNIT_ID = "ca-app-pub-3940256099942544/5224354917";
const TEST_BANNER_UNIT_ID = "ca-app-pub-3940256099942544/6300978111";

let isInitialized = false;
let adsModuleCache: MobileAdsModule | null | undefined;

function loadAdsModule() {
  if (adsModuleCache !== undefined) {
    return adsModuleCache;
  }

  try {
    // Carga diferida para evitar resolver el modulo nativo fuera de Android/iOS.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const requiredModule = require("react-native-google-mobile-ads");
    adsModuleCache = requiredModule as MobileAdsModule;
  } catch {
    adsModuleCache = null;
  }

  return adsModuleCache;
}

function getRewardedUnitId() {
  if (Platform.OS === "android") {
    return __DEV__
      ? TEST_REWARDED_UNIT_ID
      : ENABLE_REAL_ADS
        ? REWARDED_ANDROID || ""
        : "";
  }

  if (Platform.OS === "ios") {
    return __DEV__
      ? TEST_REWARDED_UNIT_ID
      : ENABLE_REAL_ADS
        ? REWARDED_IOS || ""
        : "";
  }

  return "";
}

export function getBannerUnitId() {
  if (Platform.OS === "android") {
    return __DEV__
      ? TEST_BANNER_UNIT_ID
      : ENABLE_REAL_ADS
        ? BANNER_ANDROID || null
        : null;
  }

  if (Platform.OS === "ios") {
    return __DEV__
      ? TEST_BANNER_UNIT_ID
      : ENABLE_REAL_ADS
        ? BANNER_IOS || null
        : null;
  }

  return null;
}

function hasNativeAdsPlatform() {
  return Platform.OS === "android" || Platform.OS === "ios";
}

async function waitForRewardedLoad(
  ad: RewardedAdInstance,
  loadedEvent: string,
  errorEvent: string,
  timeoutMs = 15000,
) {
  return new Promise<boolean>((resolve) => {
    let settled = false;

    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      unsubscribeLoaded();
      unsubscribeError();
      clearTimeout(timeoutId);
      resolve(value);
    };

    const unsubscribeLoaded = ad.addAdEventListener(loadedEvent, () => {
      finish(true);
    });

    const unsubscribeError = ad.addAdEventListener(errorEvent, () => {
      finish(false);
    });

    const timeoutId = setTimeout(() => {
      finish(false);
    }, timeoutMs);

    ad.load();
  });
}

export async function initializeAds(): Promise<AdsBootstrapResult> {
  if (!hasNativeAdsPlatform()) {
    return {
      enabled: false,
      rewardEnabled: false,
      bannerEnabled: false,
      message: "Anuncios reales disponibles solo en Android/iOS.",
    };
  }

  const rewardedUnitId = getRewardedUnitId();
  const bannerUnitId = getBannerUnitId();

  const rewardEnabled = Boolean(rewardedUnitId);
  const bannerEnabled = Boolean(bannerUnitId);

  if (!rewardEnabled && !bannerEnabled) {
    return {
      enabled: false,
      rewardEnabled: false,
      bannerEnabled: false,
      message: ENABLE_REAL_ADS
        ? "Configura EXPO_PUBLIC_ADMOB_REWARDED_* y/o EXPO_PUBLIC_ADMOB_BANNER_* para activar anuncios reales."
        : "Anuncios reales desactivados temporalmente. Activa EXPO_PUBLIC_ENABLE_REAL_ADS=true para monetizacion en produccion.",
    };
  }

  const adsModule = loadAdsModule();
  if (!adsModule) {
    return {
      enabled: false,
      rewardEnabled: false,
      bannerEnabled: false,
      message: "Modulo de Google Mobile Ads no disponible en esta compilacion.",
    };
  }

  const mobileAdsFactory = adsModule.default;
  if (!mobileAdsFactory) {
    return {
      enabled: false,
      rewardEnabled: false,
      bannerEnabled: false,
      message: "No se pudo cargar Google Mobile Ads.",
    };
  }

  if (!isInitialized) {
    try {
      await mobileAdsFactory().initialize();
      isInitialized = true;
    } catch {
      return {
        enabled: false,
        rewardEnabled: false,
        bannerEnabled: false,
        message: "No se pudo inicializar Google Mobile Ads.",
      };
    }
  }

  return {
    enabled: rewardEnabled || bannerEnabled,
    rewardEnabled,
    bannerEnabled,
    message: __DEV__
      ? "Anuncios activos con IDs de prueba (modo desarrollo)."
      : undefined,
  };
}

export async function watchRewardedAd(): Promise<RewardedWatchResult> {
  const rewardedUnitId = getRewardedUnitId();
  if (!rewardedUnitId) {
    return "failed";
  }

  const adsModule = loadAdsModule();
  if (!adsModule) {
    return "failed";
  }

  let ad: RewardedAdInstance;

  try {
    ad = adsModule.RewardedAd.createForAdRequest(rewardedUnitId, {
      requestNonPersonalizedAdsOnly: true,
    });
  } catch {
    return "failed";
  }

  const loaded = await waitForRewardedLoad(
    ad,
    adsModule.RewardedAdEventType.LOADED,
    adsModule.AdEventType.ERROR,
  );
  if (!loaded) {
    return "not-ready";
  }

  return new Promise<RewardedWatchResult>((resolve) => {
    let hasReward = false;
    let settled = false;

    const finish = (value: RewardedWatchResult) => {
      if (settled) return;
      settled = true;
      unsubscribeReward();
      unsubscribeClosed();
      unsubscribeError();
      resolve(value);
    };

    const unsubscribeReward = ad.addAdEventListener(
      adsModule.RewardedAdEventType.EARNED_REWARD,
      () => {
        hasReward = true;
      },
    );

    const unsubscribeClosed = ad.addAdEventListener(
      adsModule.AdEventType.CLOSED,
      () => {
        finish(hasReward ? "rewarded" : "cancelled");
      },
    );

    const unsubscribeError = ad.addAdEventListener(
      adsModule.AdEventType.ERROR,
      () => {
        finish("failed");
      },
    );

    try {
      ad.show();
    } catch {
      finish("failed");
    }
  });
}
