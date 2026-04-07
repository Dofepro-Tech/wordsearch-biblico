import { Stack } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { Platform } from "react-native";

const ADSENSE_ID = process.env.EXPO_PUBLIC_ADSENSE_ID;

export default function RootLayout() {
  return (
    <>
      {Platform.OS === "web" && ADSENSE_ID && (
        <Head>
          <script
            async
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_ID}`}
            crossOrigin="anonymous"
          />
        </Head>
      )}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
      </Stack>
      <StatusBar style="light" backgroundColor="#020617" />
    </>
  );
}
