#!/usr/bin/env node
/**
 * prepare-cloudflare.js
 * Post-build script: copia el APK (si existe) al dist y escribe _headers
 * para que Cloudflare Pages sirva el APK con el MIME type correcto.
 */

const fs = require("fs");
const path = require("path");

const DIST = path.resolve(__dirname, "../dist");
const APK_SRC = path.resolve(__dirname, "../public/downloads/palabravida.apk");
const APK_DEST_DIR = path.join(DIST, "downloads");
const APK_DEST = path.join(APK_DEST_DIR, "palabravida.apk");
const HEADERS_FILE = path.join(DIST, "_headers");
const ENV_FILE = path.resolve(__dirname, "../.env");
const MAX_PAGES_FILE_SIZE = 25 * 1024 * 1024;

function readEnvValue(key) {
  if (process.env[key]?.trim()) {
    return process.env[key].trim();
  }

  if (!fs.existsSync(ENV_FILE)) {
    return "";
  }

  const lines = fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/);
  const prefix = `${key}=`;
  const line = lines.find((entry) => entry.startsWith(prefix));
  return line ? line.slice(prefix.length).trim() : "";
}

const EXTERNAL_APK_URL = readEnvValue("EXPO_PUBLIC_APK_URL");

function validateApkFile(filePath) {
  const stats = fs.statSync(filePath);
  const header = fs.readFileSync(filePath).subarray(0, 4);
  const zipMagic = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

  if (stats.size < 1024 * 1024) {
    throw new Error(
      `APK invalida: ${path.basename(filePath)} pesa solo ${stats.size} bytes.`,
    );
  }

  if (!header.equals(zipMagic)) {
    throw new Error(
      `APK invalida: ${path.basename(filePath)} no tiene cabecera ZIP/APK valida.`,
    );
  }

  return stats.size;
}

function removeBundledApkIfPresent() {
  if (fs.existsSync(APK_DEST)) {
    fs.rmSync(APK_DEST, { force: true });
  }

  if (
    fs.existsSync(APK_DEST_DIR) &&
    fs.readdirSync(APK_DEST_DIR).length === 0
  ) {
    fs.rmSync(APK_DEST_DIR, { recursive: true, force: true });
  }
}

// 1. Copiar APK si existe en public/downloads/
if (fs.existsSync(APK_SRC)) {
  const apkSize = validateApkFile(APK_SRC);

  if (EXTERNAL_APK_URL && /^https?:\/\//i.test(EXTERNAL_APK_URL)) {
    removeBundledApkIfPresent();
    console.log(
      "ℹ️  Se usara EXPO_PUBLIC_APK_URL externa; no se copia APK a dist.",
    );
  } else if (apkSize > MAX_PAGES_FILE_SIZE) {
    removeBundledApkIfPresent();
    throw new Error(
      `APK demasiado grande para Cloudflare Pages (${Math.round(apkSize / (1024 * 1024))} MiB). Define EXPO_PUBLIC_APK_URL con una URL externa.`,
    );
  } else {
    fs.mkdirSync(APK_DEST_DIR, { recursive: true });
    fs.copyFileSync(APK_SRC, APK_DEST);
    console.log("✅ APK copiado a dist/downloads/palabravida.apk");
  }
} else {
  removeBundledApkIfPresent();
  console.log(
    "ℹ️  No se encontró public/downloads/palabravida.apk — se omite copia.",
  );
}

// 2. Escribir _headers para APK y seguridad general
const headersContent = `# Cloudflare Pages _headers
# https://developers.cloudflare.com/pages/configuration/headers/

/downloads/*.apk
  Content-Type: application/vnd.android.package-archive
  Content-Disposition: attachment

/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`;

fs.writeFileSync(HEADERS_FILE, headersContent, "utf8");
console.log("✅ dist/_headers creado.");

console.log("🚀 Preparación para Cloudflare Pages completa.");
