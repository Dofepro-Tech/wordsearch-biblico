const { onRequest } = require("firebase-functions/v2/https");
const { app, initializeBackend } = require("./server");

void initializeBackend().catch((error) => {
  console.error("No se pudo inicializar el backend de Firebase:", error);
});

exports.api = onRequest(
  {
    region: process.env.FUNCTION_REGION || "us-central1",
    timeoutSeconds: 60,
    memory: "512MiB",
  },
  app,
);
