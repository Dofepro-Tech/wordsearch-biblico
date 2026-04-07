import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useState } from "react";
import { Platform, SafeAreaView, StyleSheet } from "react-native";

import { type AuthPayload, type AuthProvider } from "@/utils/auth";
import AppLoader from "../components/AppLoader";
import AuthScreen from "../screens/AuthScreen";
import LevelScreen from "../screens/LevelScreen";
import { hasPlayerSyncApi, openRemotePlayerSession } from "../utils/playerSync";

type AuthSession = {
  provider: AuthProvider;
  displayName: string;
  email?: string;
  userId?: string;
  loggedAt: number;
};

const AUTH_KEY = "palabra-viva-auth-v1";
const PROFILE_KEY_PREFIX = "palabra-viva-profile-v1";

function toStorageSafeToken(value?: string) {
  const normalized = (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || "anon";
}

function getSessionStorageScope(
  session: Pick<AuthSession, "provider" | "displayName" | "email">,
) {
  const identity = session.email || session.displayName;
  return `${session.provider}-${toStorageSafeToken(identity)}`;
}

function getProfileStorageKey(storageScope: string) {
  return `${PROFILE_KEY_PREFIX}-${storageScope}`;
}

function shouldReplaceWithSessionName(existingName?: string) {
  if (!existingName) return true;

  const normalized = existingName.trim().toLowerCase();
  return (
    normalized.length === 0 ||
    normalized === "invitado" ||
    normalized.startsWith("jugador")
  );
}

export default function HomeScreen() {
  const [isBooting, setIsBooting] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);

  useEffect(() => {
    let mounted = true;

    const restoreSession = async () => {
      try {
        if (Platform.OS === "web") {
          // En web siempre arrancamos sin sesion y limpiamos lo que pueda haber en storage.
          await AsyncStorage.removeItem(AUTH_KEY);
        } else {
          const rawSession = await AsyncStorage.getItem(AUTH_KEY);
          if (!mounted) return;

          if (rawSession) {
            setSession(JSON.parse(rawSession) as AuthSession);
          }
        }
      } finally {
        if (mounted) {
          setIsBooting(false);
        }
      }
    };

    void restoreSession();

    return () => {
      mounted = false;
    };
  }, []);

  const handleLogin = useCallback(async (payload: AuthPayload) => {
    setIsSigningIn(true);

    try {
      let remoteSession: Awaited<
        ReturnType<typeof openRemotePlayerSession>
      > | null = null;

      if (hasPlayerSyncApi()) {
        try {
          remoteSession = await openRemotePlayerSession({
            userId: payload.userId,
            provider: payload.provider,
            displayName: payload.displayName,
            email: payload.email,
          });
        } catch {
          remoteSession = null;
        }
      }

      const nextSession: AuthSession = {
        provider: payload.provider,
        displayName: remoteSession?.displayName || payload.displayName,
        email: remoteSession?.email || payload.email,
        userId: remoteSession?.userId || payload.userId,
        loggedAt: Date.now(),
      };

      const storageScope = getSessionStorageScope(nextSession);
      const scopedProfileKey = getProfileStorageKey(storageScope);

      const rawScopedProfile = await AsyncStorage.getItem(scopedProfileKey);
      const previousProfile = rawScopedProfile
        ? (JSON.parse(rawScopedProfile) as { name?: string; avatarId?: string })
        : {};

      await Promise.all([
        AsyncStorage.setItem(AUTH_KEY, JSON.stringify(nextSession)),
        AsyncStorage.setItem(
          scopedProfileKey,
          JSON.stringify({
            name:
              !payload.email ||
              shouldReplaceWithSessionName(previousProfile.name)
                ? payload.displayName
                : previousProfile.name,
            avatarId: previousProfile.avatarId || "cat",
          }),
        ),
      ]);

      setSession(nextSession);
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    // Actualizar el estado de inmediato para que la UI responda sin esperar el await.
    setSession(null);
    try {
      await AsyncStorage.removeItem(AUTH_KEY);
    } catch {
      // Si falla el borrado el estado ya esta limpio.
    }
    // En web hacemos un reload limpio para garantizar que no quede ningun estado en memoria.
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.location.reload();
    }
  }, []);

  if (isBooting) {
    return (
      <SafeAreaView style={styles.container}>
        <AppLoader subtitle="Restaurando tu sesion y preparando el juego..." />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {session ? (
        <LevelScreen
          onLogout={handleLogout}
          storageScopeKey={getSessionStorageScope(session)}
          initialDisplayName={session.displayName}
          remoteUserId={session.userId}
        />
      ) : (
        <AuthScreen onLogin={handleLogin} isLoading={isSigningIn} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },
});
