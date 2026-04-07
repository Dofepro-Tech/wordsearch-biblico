import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    updateProfile,
} from "firebase/auth";

import { getFirebaseAuth, isFirebaseConfigured } from "./firebase";

export type AuthProvider = "google" | "facebook" | "email";

export type SocialProvider = Extract<AuthProvider, "google" | "facebook">;

export type AuthPayload = {
  provider: AuthProvider;
  displayName: string;
  email?: string;
  userId?: string;
};

// Mensajes de error de Firebase Auth en espanol.
function firebaseErrorMessage(code: string): string {
  switch (code) {
    case "auth/email-already-in-use":
      return "Ya existe una cuenta con ese correo. Intenta iniciar sesion.";
    case "auth/invalid-email":
      return "El correo no tiene un formato valido.";
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Correo o clave incorrectos.";
    case "auth/user-not-found":
      return "No hay cuenta con ese correo. Crea una nueva.";
    case "auth/weak-password":
      return "La clave debe tener al menos 6 caracteres.";
    case "auth/too-many-requests":
      return "Demasiados intentos fallidos. Intenta de nuevo en unos minutos.";
    case "auth/network-request-failed":
      return "Sin conexion a internet. Revisa tu red.";
    default:
      return "Ocurrio un error inesperado. Intenta de nuevo.";
  }
}

export type EmailAuthMode = "login" | "register";

export type EmailAuthResult =
  | { success: true; payload: AuthPayload }
  | { success: false; message: string };

/**
 * Autentica o registra al usuario con Firebase Auth (correo + clave).
 * Devuelve un resultado tipado en lugar de lanzar excepcion.
 */
export async function firebaseEmailAuth(
  mode: EmailAuthMode,
  email: string,
  password: string,
  displayName?: string,
): Promise<EmailAuthResult> {
  if (!isFirebaseConfigured()) {
    return {
      success: false,
      message:
        "Firebase no esta configurado. Agrega las variables EXPO_PUBLIC_FIREBASE_* al .env.",
    };
  }

  const auth = getFirebaseAuth();
  if (!auth) {
    return { success: false, message: "No se pudo inicializar Firebase Auth." };
  }

  try {
    let resolvedName = (displayName || "").trim();

    if (mode === "register") {
      const credential = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );
      if (resolvedName) {
        await updateProfile(credential.user, { displayName: resolvedName });
      }
      resolvedName = resolvedName || credential.user.displayName || "Jugador";
    } else {
      const credential = await signInWithEmailAndPassword(
        auth,
        email,
        password,
      );
      resolvedName = resolvedName || credential.user.displayName || "Jugador";
    }

    return {
      success: true,
      payload: {
        provider: "email",
        displayName: resolvedName,
        email: email.trim().toLowerCase(),
      },
    };
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code: unknown }).code)
        : "";
    return { success: false, message: firebaseErrorMessage(code) };
  }
}

type FinalizeSocialLoginParams = {
  provider: SocialProvider;
  accessToken?: string;
  idToken?: string;
  displayName: string;
  email?: string;
};

type ValidatedSocialPayload = {
  displayName?: string;
  email?: string;
  provider?: SocialProvider;
  userId?: string;
};

const AUTH_API_URL = process.env.EXPO_PUBLIC_AUTH_API_URL?.trim();
const ALLOW_SOCIAL_FALLBACK =
  process.env.EXPO_PUBLIC_ALLOW_SOCIAL_FALLBACK === "true";

function isLoopbackHost(hostname: string) {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1";
}

function shouldSkipRemoteValidationOnWeb(apiUrl: string) {
  const location = (
    globalThis as {
      location?: { hostname?: string };
    }
  ).location;

  if (!location?.hostname) return false;

  // Si la app corre en un dominio publico y el backend apunta a localhost,
  // no intentamos validar remoto para no bloquear el login social.
  if (isLoopbackHost(location.hostname)) return false;

  try {
    const apiHost = new URL(apiUrl).hostname;
    return isLoopbackHost(apiHost);
  } catch {
    return false;
  }
}

export function isSocialFallbackEnabled() {
  return __DEV__ || ALLOW_SOCIAL_FALLBACK;
}

export function isFirebaseEmailAvailable(): boolean {
  return isFirebaseConfigured();
}

export function getSocialFallbackPayload(
  provider: SocialProvider,
): AuthPayload {
  return {
    provider,
    displayName: provider === "google" ? "Jugador Google" : "Jugador Facebook",
  };
}

export function getAuthApiUrl() {
  return AUTH_API_URL;
}

export async function finalizeSocialLogin({
  provider,
  accessToken,
  idToken,
  displayName,
  email,
}: FinalizeSocialLoginParams): Promise<AuthPayload> {
  const basePayload: AuthPayload = { provider, displayName, email };

  if (!AUTH_API_URL) {
    return basePayload;
  }

  if (shouldSkipRemoteValidationOnWeb(AUTH_API_URL)) {
    return basePayload;
  }

  if (!accessToken && !idToken) {
    return basePayload;
  }

  try {
    const response = await fetch(
      `${AUTH_API_URL.replace(/\/$/, "")}/auth/social/validate`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          provider,
          accessToken,
          idToken,
          displayName,
          email,
        }),
      },
    );

    if (!response.ok) {
      return basePayload;
    }

    const payload = (await response.json()) as ValidatedSocialPayload;

    return {
      provider: payload.provider || provider,
      displayName: payload.displayName || displayName,
      email: payload.email || email,
      userId: payload.userId,
    };
  } catch {
    return basePayload;
  }
}
