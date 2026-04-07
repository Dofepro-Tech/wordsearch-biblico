import { makeRedirectUri } from "expo-auth-session";
import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";
import React, { useCallback, useEffect, useState } from "react";
import {
    Alert,
    Image,
    ImageBackground,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import {
    finalizeSocialLogin,
    firebaseEmailAuth,
    getAuthApiUrl,
    getSocialFallbackPayload,
    isFirebaseEmailAvailable,
    isSocialFallbackEnabled,
    type AuthPayload,
    type AuthProvider,
} from "@/utils/auth";
import SafeIcon from "../components/SafeIcon";

type AuthScreenProps = {
  onLogin: (payload: AuthPayload) => Promise<void>;
  isLoading: boolean;
};

const APP_LOGO = require("../assets/images/icon.png");
const BG_LOADING = require("../assets/images/bg-loading.jpg");
const GOOGLE_EXPO_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID;
const GOOGLE_ANDROID_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const GOOGLE_WEB_REDIRECT_URI = process.env.EXPO_PUBLIC_GOOGLE_WEB_REDIRECT_URI;
const FACEBOOK_APP_ID = process.env.EXPO_PUBLIC_FACEBOOK_APP_ID;

WebBrowser.maybeCompleteAuthSession();

function decodeJwtPayload(idToken?: string) {
  if (!idToken) return null;

  try {
    const encoded = idToken.split(".")[1] ?? "";
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const atobFn = (globalThis as { atob?: (value: string) => string }).atob;

    if (typeof atobFn !== "function") {
      return null;
    }

    const decoded = atobFn(
      base64.padEnd(Math.ceil(base64.length / 4) * 4, "="),
    );
    return JSON.parse(decoded) as {
      email?: string;
      given_name?: string;
      name?: string;
    };
  } catch {
    return null;
  }
}

export default function AuthScreen({ onLogin, isLoading }: AuthScreenProps) {
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailMode, setEmailMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState("");
  const [activeProvider, setActiveProvider] = useState<AuthProvider | null>(
    null,
  );

  const isSecureWebOrigin =
    Platform.OS !== "web"
      ? true
      : (() => {
          const webLocation = (
            globalThis as {
              location?: { protocol?: string; hostname?: string };
            }
          ).location;
          const protocol = webLocation?.protocol || "";
          const host = (webLocation?.hostname || "").toLowerCase();
          return (
            protocol === "https:" ||
            host === "localhost" ||
            host === "127.0.0.1"
          );
        })();

  const isGoogleConfigured =
    Platform.OS === "web"
      ? Boolean(GOOGLE_WEB_CLIENT_ID) && isSecureWebOrigin
      : Platform.OS === "android"
        ? Boolean(GOOGLE_ANDROID_CLIENT_ID || GOOGLE_EXPO_CLIENT_ID)
        : Platform.OS === "ios"
          ? Boolean(GOOGLE_IOS_CLIENT_ID || GOOGLE_EXPO_CLIENT_ID)
          : Boolean(
              GOOGLE_EXPO_CLIENT_ID ||
              GOOGLE_ANDROID_CLIENT_ID ||
              GOOGLE_IOS_CLIENT_ID ||
              GOOGLE_WEB_CLIENT_ID,
            );
  const isFacebookConfigured = Boolean(FACEBOOK_APP_ID);
  const socialFallbackEnabled = isSocialFallbackEnabled();
  const hasAuthApi = Boolean(getAuthApiUrl());
  const isBusy = isLoading || activeProvider !== null;

  // En web permitimos fijar un redirect exacto para que coincida con Google OAuth.
  // En nativo mantenemos scheme + path para deep-link de retorno.
  const redirectUri =
    Platform.OS === "web"
      ? (() => {
          const configuredRedirect = GOOGLE_WEB_REDIRECT_URI?.trim();
          if (configuredRedirect) {
            return configuredRedirect;
          }

          const webLocation = (
            globalThis as {
              location?: { origin?: string };
            }
          ).location;

          if (webLocation?.origin) {
            return webLocation.origin.replace(/\/$/, "");
          }

          return makeRedirectUri();
        })()
      : makeRedirectUri({
          scheme: "wordsearchbiblico",
          path: "oauthredirect",
        });

  // Solo inicializamos el request cuando tenemos credenciales reales.
  // Si se pasa null, expo-auth-session devuelve [null, null, fn] sin errores.
  const hasGoogleConfig =
    Platform.OS === "web"
      ? Boolean(GOOGLE_WEB_CLIENT_ID) && isSecureWebOrigin
      : Boolean(
          GOOGLE_WEB_CLIENT_ID ||
          GOOGLE_ANDROID_CLIENT_ID ||
          GOOGLE_IOS_CLIENT_ID ||
          GOOGLE_EXPO_CLIENT_ID,
        );

  const [googleRequest, googleResponse, promptGoogleAsync] =
    Google.useAuthRequest(
      hasGoogleConfig
        ? {
            clientId: GOOGLE_EXPO_CLIENT_ID || undefined,
            androidClientId:
              GOOGLE_ANDROID_CLIENT_ID || GOOGLE_EXPO_CLIENT_ID || undefined,
            iosClientId:
              GOOGLE_IOS_CLIENT_ID || GOOGLE_EXPO_CLIENT_ID || undefined,
            webClientId: GOOGLE_WEB_CLIENT_ID || undefined,
            redirectUri,
            scopes: ["profile", "email"],
            selectAccount: true,
          }
        : undefined,
    );

  const handleUnavailableSocialLogin = useCallback(
    async (provider: Extract<AuthProvider, "google" | "facebook">) => {
      const providerLabel = provider === "google" ? "Google" : "Facebook";

      if (
        provider === "google" &&
        Platform.OS === "web" &&
        !isSecureWebOrigin
      ) {
        Alert.alert(
          "Google no disponible en esta URL",
          "En web movil, Google OAuth solo funciona en https o localhost. Usa correo/invitado para pruebas locales, o abre la version https desplegada.",
        );
        return;
      }

      if (!socialFallbackEnabled) {
        Alert.alert(
          `${providerLabel} no disponible`,
          `Configura las variables publicas de ${providerLabel} para activar OAuth real en esta compilacion.`,
        );
        return;
      }

      if (Platform.OS === "web") {
        const confirmFn = (
          globalThis as { confirm?: (message?: string) => boolean }
        ).confirm;
        const accepted = confirmFn
          ? confirmFn(
              `No hay credenciales OAuth de ${providerLabel}. Pulsa Aceptar para entrar con acceso local temporal, o Cancelar para configurar OAuth real primero.`,
            )
          : true;

        if (!accepted) {
          return;
        }

        await onLogin(getSocialFallbackPayload(provider));
        return;
      }

      Alert.alert(
        `${providerLabel} no configurado`,
        `No hay credenciales OAuth de ${providerLabel}. ¿Quieres entrar con acceso local temporal?`,
        [
          {
            text: "Cancelar",
            style: "cancel",
          },
          {
            text: "Entrar local",
            onPress: () => {
              void onLogin(getSocialFallbackPayload(provider));
            },
          },
        ],
      );
    },
    [isSecureWebOrigin, onLogin, socialFallbackEnabled],
  );

  const firebaseAvailable = isFirebaseEmailAvailable();

  const completeSocialLogin = useCallback(
    async (
      provider: Extract<AuthProvider, "google" | "facebook">,
      accessToken: string | undefined,
      displayName: string,
      email?: string,
      idToken?: string,
    ) => {
      try {
        const payload = await finalizeSocialLogin({
          provider,
          accessToken,
          idToken,
          displayName,
          email,
        });

        await onLogin(payload);
      } catch {
        Alert.alert(
          hasAuthApi
            ? "No fue posible validar el acceso"
            : "No fue posible iniciar sesion",
          hasAuthApi
            ? "Revisa tu backend de autenticacion y vuelve a intentarlo."
            : "Intenta de nuevo en unos segundos.",
        );
      } finally {
        setActiveProvider(null);
      }
    },
    [hasAuthApi, onLogin],
  );

  const fetchGoogleProfile = useCallback(
    async (accessToken?: string, idToken?: string) => {
      const jwtProfile = decodeJwtPayload(idToken);
      const jwtName = jwtProfile?.name || jwtProfile?.given_name || "";
      const jwtEmail = jwtProfile?.email;

      if (!accessToken) {
        await completeSocialLogin(
          "google",
          undefined,
          jwtName || "Jugador Google",
          jwtEmail,
          idToken,
        );
        return;
      }

      const response = await fetch(
        "https://www.googleapis.com/oauth2/v3/userinfo",
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );

      if (!response.ok) {
        // Si falla el endpoint de perfil pero tenemos el nombre del JWT, lo usamos.
        if (jwtName) {
          await completeSocialLogin(
            "google",
            accessToken,
            jwtName,
            jwtEmail,
            idToken,
          );
          return;
        }
        throw new Error("google-profile-error");
      }

      const profile = (await response.json()) as {
        email?: string;
        given_name?: string;
        name?: string;
      };

      await completeSocialLogin(
        "google",
        accessToken,
        profile.name || profile.given_name || jwtName || "Jugador Google",
        profile.email || jwtEmail,
        idToken,
      );
    },
    [completeSocialLogin],
  );

  useEffect(() => {
    if (!googleResponse) return;

    if (googleResponse.type !== "success") {
      setActiveProvider((current: AuthProvider | null) =>
        current === "google" ? null : current,
      );
      return;
    }

    const accessToken =
      googleResponse.authentication?.accessToken ||
      (
        googleResponse as {
          params?: { access_token?: string };
        }
      ).params?.access_token;

    const idToken =
      googleResponse.authentication?.idToken ||
      (
        googleResponse as {
          params?: { id_token?: string };
        }
      ).params?.id_token;

    if (!accessToken && !idToken) {
      setActiveProvider(null);
      Alert.alert(
        "Google no devolvio acceso",
        Platform.OS === "web"
          ? "Revisa el cliente OAuth web, el origen autorizado y el redirect exacto configurado en Google Cloud."
          : "Revisa el cliente OAuth de Android y su SHA-1, e intenta otra vez.",
      );
      return;
    }

    void fetchGoogleProfile(accessToken, idToken).catch(() => {
      setActiveProvider(null);
      Alert.alert(
        "No fue posible completar Google",
        Platform.OS === "web"
          ? "Verifica el cliente OAuth web, el origen autorizado, el redirect configurado y la red del navegador."
          : "Verifica el cliente OAuth de Android, su SHA-1 y la red del dispositivo.",
      );
    });
  }, [fetchGoogleProfile, googleResponse]);

  const handleGoogleLogin = useCallback(async () => {
    if (!isGoogleConfigured) {
      await handleUnavailableSocialLogin("google");
      return;
    }

    if (!googleRequest) {
      Alert.alert(
        "Google aun no esta listo",
        "Intenta de nuevo en unos segundos.",
      );
      return;
    }

    setActiveProvider("google");

    const result = await promptGoogleAsync();
    if (result.type !== "success") {
      setActiveProvider(null);
    }
  }, [
    googleRequest,
    handleUnavailableSocialLogin,
    isGoogleConfigured,
    promptGoogleAsync,
  ]);

  const handleFacebookLogin = useCallback(async () => {
    Alert.alert(
      "Facebook proximamente",
      "Dejaremos Facebook para una actualizacion. Por ahora usa Google, correo o invitado.",
    );
  }, []);

  const handleEmailLogin = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedName = name.trim();

    setEmailError("");

    if (!normalizedEmail.includes("@") || password.trim().length < 6) {
      setEmailError(
        "Ingresa un correo valido y una clave de al menos 6 caracteres.",
      );
      return;
    }

    if (firebaseAvailable) {
      setActiveProvider("email");
      const result = await firebaseEmailAuth(
        emailMode,
        normalizedEmail,
        password.trim(),
        emailMode === "register" ? normalizedName : undefined,
      );
      setActiveProvider(null);

      if (!result.success) {
        setEmailError(result.message);
        return;
      }

      await onLogin(result.payload);
    } else {
      // Fallback local cuando Firebase no esta configurado.
      await onLogin({
        provider: "email",
        displayName: normalizedName || "Jugador",
        email: normalizedEmail,
      });
    }
  };

  return (
    <ImageBackground
      source={BG_LOADING}
      style={styles.screen}
      resizeMode="cover"
    >
      <View style={styles.overlay} />
      <View style={[styles.glow, styles.glowTop]} />
      <View style={[styles.glow, styles.glowBottom]} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <View style={styles.logoContainer}>
            <Image source={APP_LOGO} style={styles.logo} resizeMode="contain" />
          </View>
          <Text style={styles.title}>Palabra Viva</Text>
          <Text style={styles.subtitle}>
            Inicia con tu cuenta o como invitado
          </Text>

          {isGoogleConfigured && (
            <Pressable
              style={[
                styles.providerButton,
                styles.googleButton,
                isBusy && styles.disabledButton,
              ]}
              disabled={isBusy}
              onPress={() => {
                void handleGoogleLogin();
              }}
            >
              <SafeIcon name="logo-google" size={18} color="#f8fafc" />
              <Text style={styles.providerButtonText}>
                {activeProvider === "google"
                  ? "Abriendo Google..."
                  : "Continuar con Google"}
              </Text>
            </Pressable>
          )}

          {!isGoogleConfigured && (
            <Pressable
              style={[
                styles.providerButton,
                styles.unavailableProviderButton,
                isBusy && styles.disabledButton,
              ]}
              disabled={isBusy}
              onPress={() => {
                void handleGoogleLogin();
              }}
            >
              <SafeIcon name="logo-google" size={18} color="#64748b" />
              <Text style={[styles.providerButtonText, { color: "#64748b" }]}>
                Continuar con Google
              </Text>
            </Pressable>
          )}

          {isFacebookConfigured && (
            <Pressable
              style={[
                styles.providerButton,
                styles.facebookButton,
                isBusy && styles.disabledButton,
              ]}
              disabled={isBusy}
              onPress={() => {
                void handleFacebookLogin();
              }}
            >
              <SafeIcon name="logo-facebook" size={18} color="#f8fafc" />
              <Text style={styles.providerButtonText}>
                Continuar con Facebook (proximamente)
              </Text>
            </Pressable>
          )}

          {!isFacebookConfigured && (
            <Pressable
              style={[
                styles.providerButton,
                styles.unavailableProviderButton,
                isBusy && styles.disabledButton,
              ]}
              disabled={isBusy}
              onPress={() => {
                void handleFacebookLogin();
              }}
            >
              <SafeIcon name="logo-facebook" size={18} color="#64748b" />
              <Text style={[styles.providerButtonText, { color: "#64748b" }]}>
                Continuar con Facebook (proximamente)
              </Text>
            </Pressable>
          )}

          <Pressable
            style={[
              styles.providerButton,
              styles.emailToggleButton,
              isBusy && styles.disabledButton,
            ]}
            disabled={isBusy}
            onPress={() => setShowEmailForm((prev) => !prev)}
          >
            <SafeIcon name="mail" size={18} color="#dbeafe" />
            <Text style={styles.emailToggleText}>
              {showEmailForm ? "Ocultar correo" : "Continuar con correo"}
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.providerButton,
              styles.guestButton,
              isBusy && styles.disabledButton,
            ]}
            disabled={isBusy}
            onPress={() => {
              void onLogin({
                provider: "email",
                displayName: "Invitado",
              });
            }}
          >
            <SafeIcon name="person-outline" size={18} color="#94a3b8" />
            <Text style={styles.guestButtonText}>Entrar como invitado</Text>
          </Pressable>

          {Platform.OS === "web" && (
            <Pressable
              style={[
                styles.providerButton,
                styles.downloadButton,
                isBusy && styles.disabledButton,
              ]}
              disabled={isBusy}
              onPress={() => {
                if (typeof window !== "undefined") {
                  window.location.href = "/descargar";
                }
              }}
            >
              <SafeIcon name="download-outline" size={18} color="#dbeafe" />
              <Text style={styles.downloadButtonText}>
                Descargar APK Android
              </Text>
            </Pressable>
          )}

          {showEmailForm && (
            <View style={styles.formContainer}>
              {firebaseAvailable ? (
                <View style={styles.modeSwitcher}>
                  <Pressable
                    style={[
                      styles.modeTab,
                      emailMode === "login" && styles.modeTabActive,
                    ]}
                    onPress={() => {
                      setEmailMode("login");
                      setEmailError("");
                    }}
                  >
                    <Text
                      style={[
                        styles.modeTabText,
                        emailMode === "login" && styles.modeTabTextActive,
                      ]}
                    >
                      Iniciar sesion
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.modeTab,
                      emailMode === "register" && styles.modeTabActive,
                    ]}
                    onPress={() => {
                      setEmailMode("register");
                      setEmailError("");
                    }}
                  >
                    <Text
                      style={[
                        styles.modeTabText,
                        emailMode === "register" && styles.modeTabTextActive,
                      ]}
                    >
                      Crear cuenta
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <Text style={styles.emailFormHint}>
                  Firebase no esta configurado. Este acceso guarda tu perfil
                  solo en este dispositivo.
                </Text>
              )}

              {emailMode === "register" && (
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Nombre (opcional)"
                  placeholderTextColor="#94a3b8"
                  style={styles.input}
                  editable={!isBusy}
                  maxLength={20}
                />
              )}
              <TextInput
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  setEmailError("");
                }}
                placeholder="Correo"
                placeholderTextColor="#94a3b8"
                style={styles.input}
                autoCapitalize="none"
                keyboardType="email-address"
                editable={!isBusy}
              />
              <TextInput
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  setEmailError("");
                }}
                placeholder="Clave (min. 6 caracteres)"
                placeholderTextColor="#94a3b8"
                style={styles.input}
                secureTextEntry
                editable={!isBusy}
              />

              {emailError ? (
                <Text style={styles.emailError}>{emailError}</Text>
              ) : null}

              <Pressable
                style={[styles.submitButton, isBusy && styles.disabledButton]}
                disabled={isBusy}
                onPress={() => {
                  void handleEmailLogin();
                }}
              >
                <Text style={styles.submitButtonText}>
                  {activeProvider === "email"
                    ? emailMode === "register"
                      ? "Creando cuenta..."
                      : "Iniciando sesion..."
                    : emailMode === "register"
                      ? "Crear cuenta"
                      : "Iniciar sesion"}
                </Text>
              </Pressable>
            </View>
          )}

          <Text style={styles.footnote}>
            Usa Google, correo o invitado. Facebook vuelve en una proxima
            actualizacion.
          </Text>
        </View>
      </ScrollView>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    width: "100%",
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 28,
  },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(2, 6, 23, 0.52)",
  },
  glow: {
    position: "absolute",
    borderRadius: 999,
  },
  glowTop: {
    width: 360,
    height: 360,
    top: -160,
    right: -110,
    backgroundColor: "rgba(59, 130, 246, 0.26)",
  },
  glowBottom: {
    width: 360,
    height: 360,
    bottom: -170,
    left: -120,
    backgroundColor: "rgba(37, 99, 235, 0.26)",
  },
  card: {
    width: "100%",
    maxWidth: 430,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(191, 219, 254, 0.35)",
    backgroundColor: "rgba(7, 26, 62, 0.84)",
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  logoContainer: {
    alignSelf: "center",
    width: 224,
    borderRadius: 14,
    backgroundColor: "#ffffff",
    paddingHorizontal: 0,
    paddingVertical: 10,
    marginBottom: 12,
    overflow: "hidden",
  },
  logo: {
    width: 260,
    height: 115,
    alignSelf: "center",
  },
  title: {
    textAlign: "center",
    color: "#f8fafc",
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 4,
  },
  subtitle: {
    textAlign: "center",
    color: "#cbd5e1",
    fontSize: 14,
    marginBottom: 16,
  },
  providerButton: {
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    overflow: "hidden",
  },
  googleButton: {
    backgroundColor: "#2563eb",
    borderColor: "#60a5fa",
  },
  facebookButton: {
    backgroundColor: "#1e40af",
    borderColor: "#3b82f6",
  },
  unavailableProviderButton: {
    backgroundColor: "rgba(15, 23, 42, 0.72)",
    borderColor: "rgba(148, 163, 184, 0.38)",
  },
  guestButton: {
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    borderColor: "rgba(148, 163, 184, 0.3)",
  },
  guestButtonText: {
    color: "#94a3b8",
    fontWeight: "700",
    fontSize: 14,
  },
  downloadButton: {
    backgroundColor: "rgba(29, 78, 216, 0.24)",
    borderColor: "rgba(147, 197, 253, 0.4)",
  },
  downloadButtonText: {
    color: "#dbeafe",
    fontSize: 15,
    fontWeight: "800",
  },
  emailToggleButton: {
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    borderColor: "rgba(147, 197, 253, 0.42)",
  },
  providerButtonText: {
    color: "#f8fafc",
    fontWeight: "800",
    fontSize: 14,
  },
  emailToggleText: {
    color: "#dbeafe",
    fontWeight: "700",
    fontSize: 14,
  },
  formContainer: {
    marginTop: 8,
  },
  emailFormHint: {
    color: "#cbd5e1",
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.4)",
    backgroundColor: "rgba(15, 23, 42, 0.8)",
    color: "#f8fafc",
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 10,
    fontSize: 14,
  },
  submitButton: {
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    backgroundColor: "#1d4ed8",
    borderWidth: 1,
    borderColor: "#60a5fa",
    overflow: "hidden",
  },
  submitButtonText: {
    color: "#f8fafc",
    fontWeight: "800",
    fontSize: 15,
  },
  disabledButton: {
    opacity: 0.55,
  },
  footnote: {
    marginTop: 14,
    color: "#94a3b8",
    textAlign: "center",
    fontSize: 12,
    lineHeight: 17,
  },
  modeSwitcher: {
    flexDirection: "row",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.3)",
    overflow: "hidden",
    marginBottom: 12,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 9,
    alignItems: "center",
    backgroundColor: "transparent",
  },
  modeTabActive: {
    backgroundColor: "#1d4ed8",
  },
  modeTabText: {
    color: "#94a3b8",
    fontWeight: "700",
    fontSize: 13,
  },
  modeTabTextActive: {
    color: "#f8fafc",
  },
  emailError: {
    color: "#fca5a5",
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 8,
    textAlign: "center",
  },
});
