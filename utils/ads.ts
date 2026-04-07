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

export function getBannerUnitId() {
  return null;
}

export async function initializeAds(): Promise<AdsBootstrapResult> {
  return {
    enabled: false,
    rewardEnabled: false,
    bannerEnabled: false,
    message: "Anuncios reales disponibles solo en Android/iOS.",
  };
}

export async function watchRewardedAd(): Promise<RewardedWatchResult> {
  return "not-ready";
}
