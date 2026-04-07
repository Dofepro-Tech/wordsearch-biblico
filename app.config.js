const TEST_ANDROID_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const TEST_IOS_APP_ID = "ca-app-pub-3940256099942544~1458002511";

function getEnv(name) {
  return process.env[name]?.trim() || "";
}

module.exports = ({ config }) => {
  const enableRealAds =
    getEnv("EXPO_PUBLIC_ENABLE_REAL_ADS").toLowerCase() === "true";

  const androidAppId = enableRealAds
    ? getEnv("EXPO_PUBLIC_ADMOB_ANDROID_APP_ID") || TEST_ANDROID_APP_ID
    : TEST_ANDROID_APP_ID;
  const iosAppId = enableRealAds
    ? getEnv("EXPO_PUBLIC_ADMOB_IOS_APP_ID") || TEST_IOS_APP_ID
    : TEST_IOS_APP_ID;

  const baseConfig = {
    name: "Palabra Viva",
    owner: "dofepro",
    slug: "wordsearch-biblico",
    version: "1.0.0",
    orientation: "portrait",
    extra: {
      eas: {
        projectId: "b35b7d67-de13-4137-a279-7d137f3d5e04",
      },
    },
    icon: "./assets/images/icon.png",
    scheme: "wordsearchbiblico",
    userInterfaceStyle: "automatic",
    newArchEnabled: false,
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.palabraviva.wordsearchbiblico",
      buildNumber: "1.0.0",
    },
    android: {
      package: "com.palabraviva.wordsearchbiblico",
      versionCode: 1,
      adaptiveIcon: {
        backgroundColor: "#f0f4ff",
        foregroundImage: "./assets/images/android-icon-foreground.png",
        monochromeImage: "./assets/images/android-icon-monochrome.png",
      },
      edgeToEdgeEnabled: true,
      predictiveBackGestureEnabled: false,
    },
    web: {
      output: "static",
      favicon: "./assets/images/favicon.png",
    },
    plugins: [
      "expo-router",
      [
        "react-native-google-mobile-ads",
        {
          androidAppId,
          iosAppId,
          delayAppMeasurementInit: true,
        },
      ],
      [
        "expo-splash-screen",
        {
          image: "./assets/images/splash-icon.png",
          imageWidth: 220,
          resizeMode: "contain",
          backgroundColor: "#020617",
          dark: {
            image: "./assets/images/splash-icon.png",
            backgroundColor: "#020617",
          },
        },
      ],
    ],
  };

  return {
    expo: {
      ...config,
      ...baseConfig,
    },
  };
};
