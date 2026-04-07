# Backend de Palabra Viva

API Express para:

- validar login social de Google y Facebook,
- guardar estadisticas globales por nivel,
- abrir sesiones remotas de usuario,
- guardar y recuperar progreso, perfil, economia y recompensas.

## Ejecutar

1. Instala dependencias:

```bash
npm install
```

2. Copia las variables de ejemplo:

```bash
copy .env.example .env
```

3. Ajusta `CLIENT_ORIGIN` si vas a entrar desde web publica o desde otra maquina.

4. Inicia el servidor:

```bash
npm run dev
```

Por defecto escucha en `http://localhost:4000`.

## Persistencia

- El backend guarda datos en `backend/stats-db.json`.
- Si el archivo no existe, se crea al primer guardado.
- En produccion esto sirve solo como base temporal; lo recomendable es mover usuarios y progreso a una base de datos real.

Ahora el backend soporta 2 modos:

- `BACKEND_STORAGE=local`: persiste en `backend/stats-db.json` para desarrollo local.
- Firebase Functions / `BACKEND_STORAGE=firestore`: persiste en Firestore, usando las colecciones `levelStats` y `users`.

## Endpoints

### Salud

- `GET /health`

Respuesta ejemplo:

```json
{
  "ok": true,
  "service": "palabra-viva-backend"
}
```

### Estadisticas globales por nivel

- `GET /stats/levels/:levelId`
- `POST /stats/levels/:levelId/events`

Body de eventos:

```json
{
  "eventType": "started"
}
```

Valores aceptados en `eventType`:

- `started`
- `solved`

### Validacion social

- `POST /auth/social/validate`

Body ejemplo para Google:

```json
{
  "provider": "google",
  "accessToken": "token-del-proveedor",
  "idToken": "id-token-opcional",
  "displayName": "Domingo Feliz",
  "email": "usuario@ejemplo.com"
}
```

Notas:

- Google puede llegar con `accessToken`, con `idToken` o con ambos.
- Facebook usa `accessToken`.
- Si el token es valido, la respuesta devuelve `userId`, `provider`, `displayName` y `email`.

### Sesion remota de usuario

- `POST /users/session`

Body ejemplo:

```json
{
  "userId": "opcional-si-ya-existe",
  "provider": "google",
  "displayName": "Domingo Feliz",
  "email": "usuario@ejemplo.com"
}
```

Abre o actualiza una sesion remota y responde con el usuario mas su `state` actual.

### Estado remoto del jugador

- `GET /users/:userId/state`
- `PUT /users/:userId/state`

Body ejemplo de guardado:

```json
{
  "progress": {
    "currentLevelIndex": 4,
    "maxUnlockedLevel": 7
  },
  "economy": {
    "coins": 120,
    "hints": 2,
    "windHints": 1,
    "adsRemoved": false,
    "videoReadyAt": 0
  },
  "profile": {
    "name": "Domingo",
    "avatarId": "lion"
  },
  "dailyReward": {
    "streak": 3,
    "lastClaimDay": "2026-03-14",
    "nextClaimAt": 1773446400000
  },
  "dailyRace": {
    "dateKey": "2026-03-14",
    "completedLevelIds": [1, 2, 3],
    "claimed": true
  }
}
```

## Conexion con la app

En la raiz del proyecto principal define:

```bash
EXPO_PUBLIC_AUTH_API_URL=https://tu-backend-publico.com
EXPO_PUBLIC_GAME_API_URL=https://tu-backend-publico.com
```

Si esas variables estan vacias, la app funciona en modo local y no sincroniza progreso entre dispositivos.

## Firebase Functions

La raiz del proyecto ahora puede desplegar este backend en Firebase Hosting + Functions.

Resumen:

- La web exportada vive en `dist`.
- Hosting reescribe `/health`, `/auth/**`, `/stats/**` y `/users/**` hacia la funcion `api`.
- El backend reutiliza `backend/server.js` y guarda en Firestore dentro de Firebase.

Flujo:

1. Instala dependencias del backend:

```bash
npm --prefix backend install
```

2. Desde la raiz, autentica Firebase y selecciona proyecto:

```bash
npx firebase-tools login
npx firebase-tools use --add
```

3. Exporta la web:

```bash
npm run build:web
```

4. Despliega hosting + functions:

```bash
npm run deploy:firebase
```

5. En la app cliente usa como backend la URL publica del sitio Firebase Hosting, por ejemplo:

```bash
EXPO_PUBLIC_AUTH_API_URL=https://tu-proyecto.web.app
EXPO_PUBLIC_GAME_API_URL=https://tu-proyecto.web.app
```

Con eso la web y la API quedan bajo el mismo dominio, sin un subdominio separado para la API.
