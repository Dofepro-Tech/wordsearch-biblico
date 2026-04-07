import AsyncStorage from "@react-native-async-storage/async-storage";
import { getApp, getApps, initializeApp } from "firebase/app";
import {
    type Auth,
    browserLocalPersistence,
    getAuth,
    setPersistence,
} from "firebase/auth";
import { Platform } from "react-native";

type ReactNativeAuthModule = {
  getReactNativePersistence: (storage: typeof AsyncStorage) => unknown;
  initializeAuth: (
    app: ReturnType<typeof getApp>,
    deps?: { persistence?: unknown },
  ) => Auth;
};

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
  );
}

// Singleton: evita llamar initializeAuth mas de una vez (crashea en nativo).
let _auth: Auth | null = null;

function loadReactNativeAuthModule(): ReactNativeAuthModule | null {
  try {
    // @firebase/auth expone una entrada publica especifica para React Native.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("@firebase/auth") as ReactNativeAuthModule;
  } catch {
    return null;
  }
}

export function getFirebaseAuth(): Auth | null {
  if (_auth) return _auth;

  if (!isFirebaseConfigured()) return null;

  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

  if (Platform.OS !== "web") {
    const reactNativeAuth = loadReactNativeAuthModule();

    try {
      if (reactNativeAuth) {
        _auth = reactNativeAuth.initializeAuth(app, {
          persistence: reactNativeAuth.getReactNativePersistence(AsyncStorage),
        });
      } else {
        _auth = getAuth(app);
      }
    } catch {
      // Fallback seguro si auth ya fue inicializado en otro punto.
      _auth = getAuth(app);
    }
    return _auth;
  }

  // En web usamos getAuth normal + persistencia local.
  _auth = getAuth(app);
  void setPersistence(_auth, browserLocalPersistence).catch(() => {
    // Si falla, continuar con la persistencia por defecto.
  });
  return _auth;
}
