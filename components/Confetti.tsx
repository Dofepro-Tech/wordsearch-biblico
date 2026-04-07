/**
 * Confetti.tsx — Efecto de confetti puro React Native / web.
 * No requiere dependencias externas.
 * Genera N partículas animadas con posición, color, rotación y caída aleatoria.
 */
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

const COLORS = [
  "#ffffff",
  "#fde047",
  "#22d3ee",
  "#34d399",
  "#f59e0b",
  "#10b981",
  "#3b82f6",
  "#ef4444",
  "#8b5cf6",
  "#f97316",
  "#ec4899",
  "#facc15",
];

type Particle = {
  x: Animated.Value;
  y: Animated.Value;
  rotate: Animated.Value;
  opacity: Animated.Value;
  color: string;
  size: number;
  startX: number;
  borderRadius: number;
};

function buildParticles(width: number, count: number): Particle[] {
  return Array.from({ length: count }, () => {
    const size = 10 + Math.round(Math.random() * 10);
    const startX = Math.random() * width + (Math.random() - 0.5) * 80;
    return {
      x: new Animated.Value(0),
      y: new Animated.Value(0),
      rotate: new Animated.Value(0),
      opacity: new Animated.Value(1),
      color: COLORS[Math.floor(Math.random() * COLORS.length)] || "#ffffff",
      size,
      startX,
      borderRadius: Math.random() > 0.5 ? size / 2 : 2,
    };
  });
}

type ConfettiProps = {
  active: boolean;
  width?: number;
};

export default function Confetti({ active, width = 360 }: ConfettiProps) {
  const particleCount = width < 390 ? 42 : 56;
  const durationMs = width < 390 ? 1700 : 1900;
  const particles = useMemo(
    () => buildParticles(width, particleCount),
    [particleCount, width],
  );
  const started = useRef(false);

  useEffect(() => {
    started.current = false;
  }, [particles]);

  useEffect(() => {
    if (!active) {
      started.current = false;
      particles.forEach((p) => {
        p.x.setValue(0);
        p.y.setValue(0);
        p.rotate.setValue(0);
        p.opacity.setValue(0);
      });
      return;
    }

    if (started.current) return;
    started.current = true;

    particles.forEach((p, i) => {
      const delay = i * 8;
      const driftX = (Math.random() - 0.5) * 180;
      const fallY = 360 + Math.random() * 240;
      const spins = 2 + Math.random() * 3;

      p.opacity.setValue(0.98);

      Animated.parallel([
        Animated.timing(p.x, {
          toValue: driftX,
          duration: durationMs,
          delay,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(p.y, {
          toValue: fallY,
          duration: durationMs,
          delay,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(p.rotate, {
          toValue: spins,
          duration: durationMs,
          delay,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.delay(delay + durationMs * 0.45),
          Animated.timing(p.opacity, {
            toValue: 0,
            duration: durationMs * 0.55,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        ]),
      ]).start();
    });
  }, [active, durationMs, particles]);

  if (!active) return null;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.layer]}>
      {particles.map((p, i) => {
        const rotateDeg = p.rotate.interpolate({
          inputRange: [0, 1],
          outputRange: ["0deg", "360deg"],
        });

        return (
          <Animated.View
            key={i}
            style={[
              styles.particle,
              {
                left: p.startX,
                top: -24,
                width: p.size,
                height: p.size,
                borderRadius: p.borderRadius,
                backgroundColor: p.color,
                opacity: p.opacity,
                transform: [
                  { translateX: p.x },
                  { translateY: p.y },
                  { rotate: rotateDeg },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    zIndex: 30,
    elevation: 30,
  },
  particle: {
    position: "absolute",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.45)",
    shadowColor: "#ffffff",
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
});
