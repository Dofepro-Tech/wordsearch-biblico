import React from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";

type ErrorBoundaryProps = {
  children: React.ReactNode;
  fallback?: React.ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
  error: Error | null;
};

export default class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("=== ErrorBoundary Caught ===");
    console.error("Error:", error);
    console.error("ErrorInfo:", errorInfo);
    console.error("Stack:", error.stack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={styles.container}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
          >
            <View style={styles.card}>
              <Text style={styles.title}>⚠️ Error en la Aplicación</Text>
              <Text style={styles.subtitle}>
                Se produjo un error durante la inicialización.
              </Text>

              <View style={styles.errorBox}>
                <Text style={styles.errorLabel}>Detalles del Error:</Text>
                <Text style={styles.errorMessage}>
                  {this.state.error?.toString() || "Error desconocido"}
                </Text>

                {this.state.error?.stack && (
                  <Text style={styles.errorStack}>
                    {this.state.error.stack.slice(0, 500)}...
                  </Text>
                )}
              </View>

              <Text style={styles.subtitle}>
                Por favor, reporta esto al soporte técnico.
              </Text>
            </View>
          </ScrollView>
        </SafeAreaView>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#020617",
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 40,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(135, 77, 255, 0.3)",
    backgroundColor: "rgba(15, 23, 42, 0.95)",
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: "center",
  },
  title: {
    color: "#f8fafc",
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 16,
  },
  errorBox: {
    width: "100%",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(220, 38, 38, 0.5)",
    backgroundColor: "rgba(120, 25, 25, 0.2)",
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 16,
  },
  errorLabel: {
    color: "#fca5a5",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 6,
  },
  errorMessage: {
    color: "#f8fafc",
    fontSize: 13,
    fontWeight: "600",
    fontFamily: "monospace",
  },
  errorStack: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "500",
    fontFamily: "monospace",
    marginTop: 8,
  },
});
