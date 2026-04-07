import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

 
const bgImage = require("../assets/images/bg-loading.jpg") as number;

const APK_URL = process.env.EXPO_PUBLIC_APK_URL || "/downloads/palabravida.apk";

export default function DescargarScreen() {
  const router = useRouter();

  function handleDownload() {
    if (typeof window !== "undefined") {
      window.open(APK_URL, "_blank");
    }
  }

  if (Platform.OS !== "web") {
    router.replace("/");
    return null;
  }

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Image source={bgImage} style={styles.logo} contentFit="contain" />
        <Text style={styles.title}>Palabra Vida</Text>
        <Text style={styles.subtitle}>
          Descarga la app nativa para Android y disfruta sin anuncios, con
          sonidos y acceso offline.
        </Text>

        <Pressable style={styles.downloadButton} onPress={handleDownload}>
          <Text style={styles.downloadButtonText}>⬇ Descargar APK Android</Text>
        </Pressable>

        <View style={styles.instructions}>
          <Text style={styles.instructionTitle}>¿Cómo instalar?</Text>
          <Text style={styles.instructionStep}>
            1. Descarga el archivo APK en tu Android.
          </Text>
          <Text style={styles.instructionStep}>
            2. Abre el archivo desde Notificaciones o el explorador de archivos.
          </Text>
          <Text style={styles.instructionStep}>
            3. Si aparece un aviso de &quot;Fuentes desconocidas&quot;, acepta
            la instalación.
          </Text>
          <Text style={styles.instructionStep}>
            4. ¡Listo! Busca “Palabra Vida” en tu menú de aplicaciones.
          </Text>
        </View>

        <Pressable
          style={styles.backButton}
          onPress={() => router.replace("/")}
        >
          <Text style={styles.backButtonText}>← Volver al juego web</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#020617",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: "rgba(7, 26, 62, 0.92)",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(191, 219, 254, 0.3)",
    padding: 28,
    alignItems: "center",
  },
  logo: {
    width: 120,
    height: 80,
    marginBottom: 16,
    borderRadius: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: "900",
    color: "#f8fafc",
    marginBottom: 8,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    color: "#cbd5e1",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 24,
  },
  downloadButton: {
    backgroundColor: "#1d4ed8",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderWidth: 1,
    borderColor: "#60a5fa",
    marginBottom: 24,
    width: "100%",
    alignItems: "center",
  },
  downloadButtonText: {
    color: "#f8fafc",
    fontSize: 17,
    fontWeight: "900",
  },
  instructions: {
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.25)",
    padding: 16,
    width: "100%",
    marginBottom: 20,
  },
  instructionTitle: {
    color: "#93c5fd",
    fontWeight: "800",
    fontSize: 14,
    marginBottom: 10,
  },
  instructionStep: {
    color: "#cbd5e1",
    fontSize: 13,
    lineHeight: 22,
  },
  backButton: {
    paddingVertical: 10,
  },
  backButtonText: {
    color: "#60a5fa",
    fontSize: 14,
    fontWeight: "700",
  },
});
