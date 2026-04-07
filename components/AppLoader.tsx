import React from "react";
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  StyleSheet,
  Text,
  View,
} from "react-native";

type AppLoaderProps = {
  subtitle?: string;
};

const LOADING_LOGO = require("../assets/images/splash-icon.png");
const BG_LOADING = require("../assets/images/bg-loading.jpg");

export default function AppLoader({
  subtitle = "Preparando la experiencia biblica...",
}: AppLoaderProps) {
  return (
    <ImageBackground
      source={BG_LOADING}
      style={styles.screen}
      resizeMode="cover"
    >
      <View style={styles.overlay} />

      <View style={styles.card}>
        <View style={styles.logoContainer}>
          <Image
            source={LOADING_LOGO}
            style={styles.logo}
            resizeMode="contain"
          />
        </View>
        <Text style={styles.title}>Palabra Viva</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        <ActivityIndicator
          size="small"
          color="#93c5fd"
          style={styles.spinner}
        />
      </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(2, 6, 23, 0.58)",
  },
  card: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(191, 219, 254, 0.28)",
    backgroundColor: "rgba(7, 26, 62, 0.80)",
    paddingHorizontal: 24,
    paddingVertical: 28,
    alignItems: "center",
  },
  logoContainer: {
    width: 280,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    width: 248,
    height: 114,
  },
  title: {
    color: "#f8fafc",
    fontSize: 30,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  subtitle: {
    marginTop: 2,
    color: "#cbd5e1",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  spinner: {
    marginTop: 18,
  },
});
