import { Audio } from "expo-av";

export type SfxName =
  | "tap"
  | "modal"
  | "success"
  | "error"
  | "reward"
  | "levelup"
  | "completeLevel"
  | "victory"
  | "purchase"
  | "dailyReward"
  | "raceReward"
  | "videoReward"
  | "cancel";

const BACKGROUND_TRACK = require("../assets/sounds/background-music.wav");
const SFX_VOLUME = 1;
const MUSIC_VOLUME = 0.34;

const SOUND_ASSETS: Record<SfxName, number> = {
  tap: require("../assets/sounds/tap.wav"),
  modal: require("../assets/sounds/modal.wav"),
  success: require("../assets/sounds/success.wav"),
  error: require("../assets/sounds/error.wav"),
  reward: require("../assets/sounds/reward.wav"),
  levelup: require("../assets/sounds/levelup.wav"),
  completeLevel: require("../assets/sounds/levelup.wav"),
  // victory y purchase tienen su propio WAV (generado por scripts/generate-sounds.js)
  victory: require("../assets/sounds/victory.wav"),
  purchase: require("../assets/sounds/purchase.wav"),
  dailyReward: require("../assets/sounds/reward.wav"),
  raceReward: require("../assets/sounds/success.wav"),
  videoReward: require("../assets/sounds/success.wav"),
  cancel: require("../assets/sounds/tap.wav"),
};

let audioModeReady = false;
let backgroundMusic: Audio.Sound | null = null;
let backgroundMusicPromise: Promise<void> | null = null;

async function ensureAudioMode() {
  if (audioModeReady) return;

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    staysActiveInBackground: false,
    playsInSilentModeIOS: true,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  });

  audioModeReady = true;
}

export async function playSfx(name: SfxName) {
  try {
    await ensureAudioMode();

    const { sound } = await Audio.Sound.createAsync(SOUND_ASSETS[name], {
      shouldPlay: true,
      volume: SFX_VOLUME,
    });

    sound.setOnPlaybackStatusUpdate((status) => {
      if (!status.isLoaded) return;
      if (status.didJustFinish) {
        void sound.unloadAsync();
      }
    });
  } catch {
    // Evitamos romper la experiencia si el audio falla.
  }
}

export async function startBackgroundMusic() {
  try {
    await ensureAudioMode();

    if (backgroundMusic) {
      const status = await backgroundMusic.getStatusAsync();
      if (status.isLoaded) {
        await backgroundMusic.setIsLoopingAsync(true);
        await backgroundMusic.setVolumeAsync(MUSIC_VOLUME);

        if (!status.isPlaying) {
          await backgroundMusic.playAsync();
        }
      }

      return;
    }

    if (backgroundMusicPromise) {
      await backgroundMusicPromise;
      return;
    }

    backgroundMusicPromise = (async () => {
      const { sound } = await Audio.Sound.createAsync(BACKGROUND_TRACK, {
        shouldPlay: true,
        isLooping: true,
        volume: MUSIC_VOLUME,
      });

      backgroundMusic = sound;
    })();

    await backgroundMusicPromise;
  } catch {
    // Evitamos romper la experiencia si el audio falla.
  } finally {
    backgroundMusicPromise = null;
  }
}

export async function stopBackgroundMusic() {
  try {
    if (!backgroundMusic) return;

    const sound = backgroundMusic;
    backgroundMusic = null;

    const status = await sound.getStatusAsync();
    if (status.isLoaded) {
      if (status.isPlaying) {
        await sound.stopAsync();
      }

      await sound.unloadAsync();
    }
  } catch {
    // Evitamos romper la experiencia si el audio falla.
  }
}
