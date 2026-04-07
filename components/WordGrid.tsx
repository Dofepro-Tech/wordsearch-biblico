// components/WordGrid.tsx

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
    Animated,
    type GestureResponderEvent,
    StyleSheet,
    Text,
    View,
} from "react-native";

type Cell = { row: number; col: number };

type WordGridProps = {
  grid: string[][];
  foundCellKeys: string[];
  lastFoundCellKeys: string[];
  shakeKey: number;
  availableWidth?: number;
  onWordSelected: (word: string, cells: Cell[]) => void;
  onDraggingChange?: (dragging: boolean) => void;
};

export default function WordGrid({
  grid,
  foundCellKeys,
  lastFoundCellKeys,
  shakeKey,
  availableWidth,
  onWordSelected,
  onDraggingChange,
}: WordGridProps) {
  const [selectedCells, setSelectedCells] = useState<Cell[]>([]);
  const isDraggingRef = useRef(false);
  const startCellRef = useRef<Cell | null>(null);
  const directionRef = useRef<Cell | null>(null);
  const selectedCellsRef = useRef<Cell[]>([]);

  const foundSet = useMemo(() => new Set(foundCellKeys), [foundCellKeys]);
  const lastFoundSet = useMemo(
    () => new Set(lastFoundCellKeys),
    [lastFoundCellKeys],
  );

  const pulse = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    return () => {
      onDraggingChange?.(false);
    };
  }, [onDraggingChange]);

  const fallbackCellSize = useMemo(() => {
    const boardSize = grid.length;

    if (boardSize >= 15) return 19;
    if (boardSize === 14) return 20;
    if (boardSize === 13) return 22;
    if (boardSize === 12) return 24;
    if (boardSize === 11) return 27;
    return 30;
  }, [grid.length]);

  const cellMargin = fallbackCellSize <= 22 ? 1 : 2;
  const cellSize = useMemo(() => {
    if (!availableWidth) return fallbackCellSize;

    const boardSize = grid.length;
    const maxCellByWidth = Math.floor(
      availableWidth / boardSize - cellMargin * 2,
    );

    return Math.max(16, Math.min(fallbackCellSize, maxCellByWidth));
  }, [availableWidth, cellMargin, fallbackCellSize, grid.length]);

  const letterSize = Math.max(10, Math.round(cellSize * 0.43));
  const cellRadius = Math.max(5, Math.round(cellSize * 0.22));
  const cellStride = cellSize + cellMargin * 2;

  useEffect(() => {
    if (lastFoundCellKeys.length === 0) return;

    pulse.setValue(0);
    Animated.sequence([
      Animated.timing(pulse, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }),
      Animated.timing(pulse, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [lastFoundCellKeys, pulse]);

  useEffect(() => {
    if (!shakeKey) return;

    shake.setValue(0);
    Animated.sequence([
      Animated.timing(shake, {
        toValue: 1,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: -1,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: 1,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: 0,
        duration: 90,
        useNativeDriver: true,
      }),
    ]).start();
  }, [shakeKey, shake]);

  const beginSelection = (row: number, col: number) => {
    const next = [{ row, col }];

    isDraggingRef.current = true;
    startCellRef.current = { row, col };
    directionRef.current = null;
    selectedCellsRef.current = next;
    setSelectedCells(next);
    onDraggingChange?.(true);
  };

  const sign = (value: number) => (value === 0 ? 0 : value > 0 ? 1 : -1);

  const inferDirection = (dRow: number, dCol: number): Cell | null => {
    if (dRow === 0 && dCol === 0) return null;
    if (dRow === 0) return { row: 0, col: sign(dCol) };
    if (dCol === 0) return { row: sign(dRow), col: 0 };

    // Diagonal si la diferencia entre ejes es pequeña; si no, elegimos eje dominante.
    if (Math.abs(Math.abs(dRow) - Math.abs(dCol)) <= 1) {
      return { row: sign(dRow), col: sign(dCol) };
    }

    if (Math.abs(dRow) > Math.abs(dCol)) {
      return { row: sign(dRow), col: 0 };
    }

    return { row: 0, col: sign(dCol) };
  };

  const buildCellsFromStart = (
    start: Cell,
    direction: Cell,
    target: Cell,
  ): Cell[] => {
    const dRow = target.row - start.row;
    const dCol = target.col - start.col;

    let steps = 0;
    if (direction.row === 0) {
      if (dRow !== 0) return [start];
      if (dCol * direction.col < 0) return [start];
      steps = Math.abs(dCol);
    } else if (direction.col === 0) {
      if (dCol !== 0) return [start];
      if (dRow * direction.row < 0) return [start];
      steps = Math.abs(dRow);
    } else {
      if (dRow * direction.row < 0 || dCol * direction.col < 0) return [start];
      steps = Math.min(Math.abs(dRow), Math.abs(dCol));
    }

    const cells: Cell[] = [];
    for (let i = 0; i <= steps; i++) {
      const row = start.row + direction.row * i;
      const col = start.col + direction.col * i;
      if (row < 0 || col < 0 || row >= grid.length || col >= grid.length) {
        break;
      }
      cells.push({ row, col });
    }

    return cells.length > 0 ? cells : [start];
  };

  const extendSelection = (row: number, col: number) => {
    if (!isDraggingRef.current) return;

    const start = startCellRef.current;
    if (!start) return;

    const dRowFromStart = row - start.row;
    const dColFromStart = col - start.col;

    const direction =
      directionRef.current || inferDirection(dRowFromStart, dColFromStart);
    if (!direction) return;

    directionRef.current = direction;

    const next = buildCellsFromStart(start, direction, { row, col });
    selectedCellsRef.current = next;
    setSelectedCells(next);
  };

  const finishSelection = () => {
    const selected = selectedCellsRef.current;

    if (selected.length > 1) {
      const word = selected.map((c) => grid[c.row][c.col]).join("");
      onWordSelected(word, selected);
    }

    isDraggingRef.current = false;
    startCellRef.current = null;
    directionRef.current = null;
    selectedCellsRef.current = [];
    setSelectedCells([]);
    onDraggingChange?.(false);
  };

  const getCellFromTouchEvent = (event: GestureResponderEvent) => {
    const x = event.nativeEvent.locationX;
    const y = event.nativeEvent.locationY;

    const row = Math.floor(y / cellStride);
    const col = Math.floor(x / cellStride);

    if (row < 0 || col < 0 || row >= grid.length || col >= grid.length) {
      return null;
    }

    return { row, col } as Cell;
  };

  const handleTouchStart = (event: GestureResponderEvent) => {
    const cell = getCellFromTouchEvent(event);
    if (!cell) return;
    beginSelection(cell.row, cell.col);
  };

  const handleTouchMove = (event: GestureResponderEvent) => {
    const cell = getCellFromTouchEvent(event);
    if (!cell) return;
    extendSelection(cell.row, cell.col);
  };

  const scale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });
  const glowOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 0.22],
  });
  const translateX = shake.interpolate({
    inputRange: [-1, 1],
    outputRange: [-8, 8],
  });

  return (
    <Animated.View style={[styles.gridWrap, { transform: [{ translateX }] }]}>
      <View
        style={[styles.grid, { touchAction: "none" } as any]}
        onPointerCancel={finishSelection}
        onPointerUp={finishSelection}
        onResponderGrant={handleTouchStart}
        onResponderMove={handleTouchMove}
        onResponderRelease={finishSelection}
        onResponderTerminate={finishSelection}
        onStartShouldSetResponder={() => true}
        onStartShouldSetResponderCapture={() => true}
        onMoveShouldSetResponder={() => true}
        onMoveShouldSetResponderCapture={() => isDraggingRef.current}
      >
        {grid.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.row}>
            {row.map((letter, colIndex) => {
              const key = `${rowIndex}-${colIndex}`;
              const isSelected = selectedCells.some(
                (c) => c.row === rowIndex && c.col === colIndex,
              );
              const isFound = foundSet.has(key);
              const isLastFound = lastFoundSet.has(key);

              return (
                <Animated.View
                  key={key}
                  onPointerDown={() => beginSelection(rowIndex, colIndex)}
                  onPointerEnter={() => extendSelection(rowIndex, colIndex)}
                  style={[
                    styles.cell,
                    {
                      width: cellSize,
                      height: cellSize,
                      margin: cellMargin,
                      borderRadius: cellRadius,
                    },
                    isSelected && styles.cellSelected,
                    isFound && styles.cellFound,
                    isLastFound && { transform: [{ scale }] },
                  ]}
                >
                  {isLastFound && (
                    <Animated.View
                      style={[
                        styles.glow,
                        { opacity: glowOpacity, pointerEvents: "none" },
                      ]}
                    />
                  )}
                  <Text
                    style={[
                      styles.letter,
                      { fontSize: letterSize },
                      isFound && styles.letterFound,
                    ]}
                  >
                    {letter}
                  </Text>
                </Animated.View>
              );
            })}
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  gridWrap: { alignSelf: "center" },
  grid: { marginTop: 12, alignSelf: "center", userSelect: "none" },
  row: { flexDirection: "row" },
  cell: {
    borderWidth: 1,
    borderColor: "#d0d7de",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#ffffff",
    overflow: "hidden",
  },
  cellSelected: { backgroundColor: "#dbeafe", borderColor: "#3b82f6" },
  cellFound: { backgroundColor: "#1d4ed8", borderColor: "#1e40af" },
  letter: { fontSize: 15, fontWeight: "800", color: "#111827" },
  letterFound: { color: "#ffffff" },
  glow: { position: "absolute", inset: 0, backgroundColor: "#ffffff" },
});
