import { Platform } from "react-native";

export type CustomerInfo = {
  allPurchasedProductIdentifiers: string[];
};

type PurchasesStoreProduct = {
  priceString?: string;
};

type PurchasesModule = {
  LOG_LEVEL: { DEBUG: unknown; INFO: unknown };
  PRODUCT_CATEGORY: { NON_SUBSCRIPTION: unknown };
  setLogLevel: (level: unknown) => void;
  configure: (config: { apiKey: string }) => void;
  getProducts: (
    productIds: string[],
    category: unknown,
  ) => Promise<PurchasesStoreProduct[]>;
  purchaseStoreProduct: (product: PurchasesStoreProduct) => Promise<{
    productIdentifier: string;
    customerInfo: CustomerInfo;
  }>;
  getCustomerInfo: () => Promise<CustomerInfo>;
};

export type StorePackId = "super" | "mega" | "maestro";

type ProductKey = StorePackId | "removeAds";

type IapResult = {
  enabled: boolean;
  reason?:
    | "not-native"
    | "missing-api-key"
    | "disabled-by-config"
    | "missing-native-module"
    | "configure-failed";
};

type PurchaseResult = {
  success: boolean;
  cancelled?: boolean;
  reason?:
    | "not-configured"
    | "missing-product-id"
    | "product-not-found"
    | "purchase-failed";
  productId?: string;
  customerInfo?: CustomerInfo;
};

const IOS_API_KEY = process.env.EXPO_PUBLIC_RC_IOS_API_KEY?.trim();
const ANDROID_API_KEY = process.env.EXPO_PUBLIC_RC_ANDROID_API_KEY?.trim();
const ENABLE_REAL_IAP =
  process.env.EXPO_PUBLIC_ENABLE_REAL_IAP?.trim().toLowerCase() === "true";

const PRODUCT_IDS: Record<ProductKey, string> = {
  super: process.env.EXPO_PUBLIC_IAP_PRODUCT_SUPER?.trim() || "",
  mega: process.env.EXPO_PUBLIC_IAP_PRODUCT_MEGA?.trim() || "",
  maestro:
    process.env.EXPO_PUBLIC_IAP_PRODUCT_MAESTRO?.trim() ||
    process.env.EXPO_PUBLIC_IAP_PRODUCT_ULTRA?.trim() ||
    "",
  removeAds: process.env.EXPO_PUBLIC_IAP_PRODUCT_REMOVE_ADS?.trim() || "",
};

let isConfigured = false;
let purchasesCache: PurchasesModule | null | undefined;

function loadPurchasesModule() {
  if (purchasesCache !== undefined) {
    return purchasesCache;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const requiredModule = require("react-native-purchases") as {
      default?: PurchasesModule;
    };
    purchasesCache = (requiredModule.default ??
      requiredModule) as PurchasesModule;
  } catch {
    purchasesCache = null;
  }

  return purchasesCache;
}

function getApiKeyForPlatform() {
  if (Platform.OS === "ios") return IOS_API_KEY;
  if (Platform.OS === "android") return ANDROID_API_KEY;
  return undefined;
}

function isNativePurchasesPlatform() {
  return Platform.OS === "ios" || Platform.OS === "android";
}

export function getRemoveAdsProductId() {
  return PRODUCT_IDS.removeAds;
}

export async function initializeIap(): Promise<IapResult> {
  if (!isNativePurchasesPlatform()) {
    return { enabled: false, reason: "not-native" };
  }

  if (!ENABLE_REAL_IAP) {
    return { enabled: false, reason: "disabled-by-config" };
  }

  const apiKey = getApiKeyForPlatform();
  if (!apiKey) {
    return { enabled: false, reason: "missing-api-key" };
  }

  const purchases = loadPurchasesModule();
  if (!purchases) {
    return { enabled: false, reason: "missing-native-module" };
  }

  if (!isConfigured) {
    try {
      purchases.setLogLevel(
        __DEV__ ? purchases.LOG_LEVEL.DEBUG : purchases.LOG_LEVEL.INFO,
      );
      purchases.configure({ apiKey });
      isConfigured = true;
    } catch {
      isConfigured = false;
      return { enabled: false, reason: "configure-failed" };
    }
  }

  return { enabled: true };
}

async function getStoreProduct(productId: string) {
  if (!productId) return null;

  const purchases = loadPurchasesModule();
  if (!purchases) return null;

  const products = await purchases.getProducts(
    [productId],
    purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION,
  );

  return (products[0] || null) as PurchasesStoreProduct | null;
}

export async function loadStorePrices() {
  const init = await initializeIap();
  if (!init.enabled) {
    return {} as Partial<Record<ProductKey, string>>;
  }

  const keys = Object.keys(PRODUCT_IDS) as ProductKey[];
  const prices: Partial<Record<ProductKey, string>> = {};

  for (const key of keys) {
    const productId = PRODUCT_IDS[key];
    if (!productId) continue;

    try {
      const product = await getStoreProduct(productId);
      if (product?.priceString) {
        prices[key] = product.priceString;
      }
    } catch {
      // Si falla el precio de un SKU puntual, mantenemos fallback en UI.
    }
  }

  return prices;
}

async function purchaseByProductId(productId: string): Promise<PurchaseResult> {
  const init = await initializeIap();
  if (!init.enabled) {
    return { success: false, reason: "not-configured" };
  }

  const purchases = loadPurchasesModule();
  if (!purchases) {
    return { success: false, reason: "not-configured" };
  }

  if (!productId) {
    return { success: false, reason: "missing-product-id" };
  }

  const product = await getStoreProduct(productId);
  if (!product) {
    return { success: false, reason: "product-not-found" };
  }

  try {
    const result = await purchases.purchaseStoreProduct(product);
    return {
      success: true,
      productId: result.productIdentifier,
      customerInfo: result.customerInfo,
    };
  } catch (error) {
    const maybeCancelled = error as { userCancelled?: boolean };
    if (maybeCancelled.userCancelled) {
      return { success: false, cancelled: true };
    }

    return { success: false, reason: "purchase-failed" };
  }
}

export async function purchasePack(packId: string) {
  if (packId !== "super" && packId !== "mega" && packId !== "maestro") {
    return { success: false, reason: "missing-product-id" } as PurchaseResult;
  }

  return purchaseByProductId(PRODUCT_IDS[packId]);
}

export async function purchaseRemoveAds() {
  return purchaseByProductId(PRODUCT_IDS.removeAds);
}

export async function hasPurchasedProduct(productId: string) {
  const init = await initializeIap();
  if (!init.enabled || !productId) return false;

  const purchases = loadPurchasesModule();
  if (!purchases) return false;

  try {
    const customerInfo = await purchases.getCustomerInfo();
    return customerInfo.allPurchasedProductIdentifiers.includes(productId);
  } catch {
    return false;
  }
}
