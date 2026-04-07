# Palabra Viva - Sopa de Letras Biblica

Juego de sopa de letras biblica construido con Expo + React Native (SDK 54). por Domingo Feliz

## Estado del proyecto

- App principal funcional (autenticacion, juego, progreso, economia, tienda, recompensas).
- 150 niveles activos.
- Backend compatible con estadisticas globales, sesiones remotas y guardado de progreso por usuario.
- Login con Google preparado para accessToken o idToken.
- Banner nativo de AdMob integrado para Android/iOS.
- `expo-doctor` en verde (17/17 checks).

## Requisitos

- Node.js 18+
- npm 9+
- Expo CLI (via `npx expo ...`)

## Inicio rapido

```bash
npm install
npm run web
```

Tambien puedes iniciar por plataforma:

```bash
npm run android
npm run ios
```

## Variables de entorno

Crea un archivo `.env` en la raiz con base en `.env.example`.

Variables principales:

- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
- `EXPO_PUBLIC_GOOGLE_WEB_REDIRECT_URI` (URL exacta autorizada en Google OAuth para web)
- `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`
- `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`
- `EXPO_PUBLIC_FACEBOOK_APP_ID`
- `EXPO_PUBLIC_AUTH_API_URL` (backend para validacion social y sesion remota)
- `EXPO_PUBLIC_GAME_API_URL` (backend para estadisticas y guardado remoto; si falta, reutiliza AUTH_API_URL)
- `EXPO_PUBLIC_ALLOW_SOCIAL_FALLBACK` (controla acceso local temporal fuera de desarrollo)
- `EXPO_PUBLIC_RC_ANDROID_API_KEY` / `EXPO_PUBLIC_RC_IOS_API_KEY` (RevenueCat)
- `EXPO_PUBLIC_ENABLE_REAL_ADS` (activar anuncios reales en Android/iOS)
- `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID` / `EXPO_PUBLIC_ADMOB_IOS_APP_ID`
- `EXPO_PUBLIC_ADMOB_REWARDED_ANDROID` / `EXPO_PUBLIC_ADMOB_REWARDED_IOS`
- `EXPO_PUBLIC_ADMOB_BANNER_ANDROID` / `EXPO_PUBLIC_ADMOB_BANNER_IOS`
- `EXPO_PUBLIC_ADSENSE_ID` / `EXPO_PUBLIC_ADSENSE_SLOT_GAME` (web)

Anuncios reales (AdMob):

- El plugin `react-native-google-mobile-ads` se configura desde `app.config.js`.
- El banner nativo se renderiza desde `components/MonetizationBanner.native.tsx`.
- En desarrollo nativo la app usa IDs de prueba automaticamente para banner y rewarded.
- Si `EXPO_PUBLIC_ENABLE_REAL_ADS=false`, los anuncios reales quedan apagados y el juego no monetiza en produccion.
- Para release definitivo, define App IDs reales, unit IDs reales y cambia `EXPO_PUBLIC_ENABLE_REAL_ADS=true`.
- Este repo incluye `patch-package` para conservar un workaround local de compatibilidad de `react-native-google-mobile-ads` con esta combinacion de Expo/RN.

AdSense web:

- El script global se carga desde `app/_layout.tsx` cuando `EXPO_PUBLIC_ADSENSE_ID` esta definido.
- El slot del juego web se renderiza en `screens/LevelScreen.tsx` usando `EXPO_PUBLIC_ADSENSE_SLOT_GAME`.
- Si falta cualquiera de esas 2 variables, el bloque de AdSense no se muestra (fallback seguro).

Campos exactos a copiar en AdMob:

- App ID Android (formato `ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy`) -> `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`
- App ID iOS (formato `ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy`) -> `EXPO_PUBLIC_ADMOB_IOS_APP_ID`
- Rewarded Unit ID Android (formato `ca-app-pub-xxxxxxxxxxxxxxxx/zzzzzzzzzz`) -> `EXPO_PUBLIC_ADMOB_REWARDED_ANDROID`
- Rewarded Unit ID iOS (formato `ca-app-pub-xxxxxxxxxxxxxxxx/zzzzzzzzzz`) -> `EXPO_PUBLIC_ADMOB_REWARDED_IOS`
- Banner Unit ID Android (formato `ca-app-pub-xxxxxxxxxxxxxxxx/zzzzzzzzzz`) -> `EXPO_PUBLIC_ADMOB_BANNER_ANDROID`
- Banner Unit ID iOS (formato `ca-app-pub-xxxxxxxxxxxxxxxx/zzzzzzzzzz`) -> `EXPO_PUBLIC_ADMOB_BANNER_IOS`

Si vas a borrar todo en Expo/EAS y subir definitivo:

1. Borra el proyecto anterior en Expo/EAS.
2. Ejecuta `npx eas login`.
3. Ejecuta `npx eas init` en esta carpeta para crear y vincular el nuevo proyecto.
4. Verifica que se escriba el nuevo `projectId` en la configuracion de Expo.
5. Carga tus variables reales (`.env` local y/o `eas secret:create`).
6. Lanza build: `npm run build:android` y luego `npm run submit:android`.

## OAuth (Google y Facebook)

Sin credenciales OAuth reales, los botones sociales pueden usar acceso local temporal.
Con credenciales reales, activan flujo OAuth completo.

Google en Android:

- El proyecto usa el package `com.palabraviva.wordsearchbiblico`.
- Debes crear un cliente OAuth de tipo Android con ese package y la SHA-1 correcta.
- La app tolera respuestas con `accessToken` o solo `idToken`, pero igual requiere que el cliente OAuth este bien configurado.
- Si Google falla en Android, casi siempre el problema real es SHA-1 incorrecta, cliente equivocado o credencial no publicada.

Redirect URI usados por la app:

- Web local: `http://localhost:8081`
- Web produccion: `EXPO_PUBLIC_GOOGLE_WEB_REDIRECT_URI` o, si no se define, el `origin` actual del navegador
- Nativo: `wordsearchbiblico://oauthredirect`

Tienda real:

- La integracion real actual usa RevenueCat + Google Play / App Store y solo funciona en Android/iOS nativos.
- En web la tienda sigue siendo visual y de prueba; para cobro web real habria que integrar otra pasarela distinta.

## Backend social (opcional)

El backend vive en [backend/README.md](backend/README.md).

```bash
npm --prefix backend install
npm run backend
```

Si el cliente se conecta al backend local:

```bash
EXPO_PUBLIC_AUTH_API_URL=http://localhost:4000
```

El backend actual expone:

- `GET /health`
- `GET /stats/levels/:levelId`
- `POST /stats/levels/:levelId/events`
- `POST /auth/social/validate`
- `POST /users/session`
- `GET /users/:userId/state`
- `PUT /users/:userId/state`

Importante:

- Si `EXPO_PUBLIC_AUTH_API_URL` y `EXPO_PUBLIC_GAME_API_URL` estan vacias, la app sigue funcionando, pero el progreso queda local en el dispositivo.
- La app no esta realmente online hasta que despliegues este backend y pongas una URL publica en esas variables.
- El backend persiste datos en `backend/stats-db.json`; para produccion conviene migrarlo a una base de datos real.

## Firebase Hosting + Functions

Este repo ya queda preparado para desplegar web + backend en Firebase.

Arquitectura recomendada:

- Firebase Hosting sirve la web exportada en `dist`.
- Firebase Functions expone la API Express del backend.
- Hosting reescribe `/health`, `/auth/**`, `/stats/**` y `/users/**` a la funcion `api`.
- En produccion el backend usa Firestore, no `stats-db.json`.

Archivos clave:

- `firebase.json`
- `backend/index.js`
- `backend/server.js`
- `backend/storage.js`

Preparacion inicial:

```bash
npm --prefix backend install
npx firebase-tools login
npx firebase-tools use --add
```

Si quieres guardar el alias del proyecto en el repo, puedes partir de `.firebaserc.example` y crear tu `.firebaserc` local.

Despliegue completo:

```bash
npm run deploy:firebase
```

Despliegue por separado:

```bash
npm run deploy:firebase:hosting
npm run deploy:firebase:backend
```

Variables del cliente cuando uses Firebase Hosting como web + API:

```bash
EXPO_PUBLIC_AUTH_API_URL=https://tu-proyecto.web.app
EXPO_PUBLIC_GAME_API_URL=https://tu-proyecto.web.app
```

Con eso el cliente llama a la API bajo el mismo dominio del sitio, sin una URL separada para backend.

## Que falta para estar online

1. Desplegar el backend de `backend/server.js` en una URL publica.
2. Definir `EXPO_PUBLIC_AUTH_API_URL` y `EXPO_PUBLIC_GAME_API_URL` con esa URL.
3. Configurar Google OAuth real para web, Android y iOS, incluyendo la SHA-1 de Android.
4. Definir credenciales reales de Firebase si quieres correo/contrasena productivo.
5. Definir App IDs y unit IDs reales de AdMob y activar `EXPO_PUBLIC_ENABLE_REAL_ADS=true`.
6. Generar una nueva build Android despues de cualquier cambio nativo de anuncios o credenciales.
7. Probar login Google, guardado remoto, banner y recompensas en una build real.

## Scripts utiles

- `npm run web`
- `npm run android`
- `npm run prebuild:android`
- `npm run prebuild:android:clean`
- `npm run ios`
- `npm run lint`
- `npm run typecheck`
- `npm run doctor`
- `npm run backend`

## Android Studio

Este proyecto usa Expo + React Native con prebuild nativo. No usa Capacitor.

La forma correcta de llevarlo a Android Studio es trabajar con la carpeta `android` generada por Expo, no agregar una capa de Capacitor.

Si la carpeta `android` no existe en algun entorno, puedes generarla asi:

```bash
npm install
npm run prebuild:android
```

Despues abre la carpeta `android` en Android Studio.

Notas importantes:

- Android Studio trabaja sobre la carpeta `android`.
- Capacitor no es necesario en este proyecto y mezclarlo con Expo Router + React Native solo agregaria complejidad y riesgo.
- Si quieres volver a generar el proyecto nativo desde cero, usa `npm run prebuild:android:clean`.

Flujo recomendado en Android Studio:

1. Abre Android Studio.
2. Elige `Open` y selecciona la carpeta `android`.
3. Espera a que termine el `Gradle Sync`.
4. Verifica que el SDK de Android y Java 17 esten configurados.
5. Inicia un emulador o conecta un telefono con depuracion USB.
6. Ejecuta la app con el boton `Run` sobre el modulo `app`.

Si quieres generar APK local desde Android Studio:

1. Abre la carpeta `android`.
2. Espera a que termine el `Gradle Sync`.
3. Ve a `Build` -> `Build Bundle(s) / APK(s)` -> `Build APK(s)`.
4. Espera a que termine la compilacion.
5. El APK queda en `android/app/build/outputs/apk/release/app-release.apk` si haces release local.

Tambien puedes compilarlo por terminal desde la raiz del proyecto:

```bash
cd android
./gradlew assembleRelease
```

Salida validada en este proyecto:

- `android/app/build/outputs/apk/release/app-release.apk`

Si Android Studio pide sincronizar o actualizar Gradle, deja que termine antes de correr la app.

Si cambias plugins nativos, permisos o dependencias nativas y quieres regenerar desde cero:

```bash
npm run prebuild:android:clean
```

Notas:

- `expo-doctor` debe estar limpio antes de generar la carpeta nativa.
- La carpeta `android` esta ignorada por Git en este repo, asi que puedes regenerarla localmente sin ensuciar commits.
- Para builds locales desde Android Studio necesitas Android SDK, Java 17 y un emulador o dispositivo configurado.

## APK local opcional

Si quieres ofrecer descarga del APK desde la web, puedes dejar un archivo local en `public/downloads/palabravida.apk` o apuntar a una URL externa con `EXPO_PUBLIC_APK_URL`.

Si vas a probar primero el APK local generado por Android Studio o Gradle, el archivo actual sale en `android/app/build/outputs/apk/release/app-release.apk`.

Ese APK no forma parte del codigo fuente y puede regenerarse cuando saques una nueva build.

## iPhone / iOS

Android Studio no compila para iPhone.

Para iPhone tienes 2 opciones:

1. Xcode en macOS

```bash
npm install
npm run ios
```

Si en algun momento necesitas la carpeta nativa de iOS, debes generarla con Expo:

```bash
npx expo prebuild --platform ios
```

1. EAS Build en la nube

```bash
npx eas login
npx eas init
npm run build:ios
npm run submit:ios
```

Resumen rapido:

- Android Studio: solo Android.
- Xcode: iPhone/iOS en Mac.
- EAS Build: iPhone/iOS en la nube sin compilar desde Android Studio.

## Build y release (EAS)

```bash
npx eas login
npx eas init
npm run build:apk
npm run build:android
npm run build:ios
npm run submit:android
npm run submit:ios
```

Identificadores actuales:

- Android package: `com.palabraviva.wordsearchbiblico`
- iOS bundle identifier: `com.palabraviva.wordsearchbiblico`
- Scheme: `wordsearchbiblico`

## Estructura base

- [app](app)
- [screens](screens)
- [components](components)
- [data](data)
- [utils](utils)
- [backend](backend)

## Licencia

Este proyecto se distribuye bajo licencia MIT. Ver [LICENSE](LICENSE).
