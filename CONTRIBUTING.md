# Contribuir a Palabra Viva

Gracias por querer aportar.

## Flujo recomendado

1. Haz un fork del repositorio.
2. Crea una rama por cambio:

```bash
git checkout -b feat/mi-cambio
```

3. Instala dependencias y valida:

```bash
npm install
npm run lint
```

4. Prueba en web o dispositivo:

```bash
npm run web
```

5. Crea un Pull Request con:

- objetivo del cambio
- capturas (si toca UI)
- pasos para probar

## Estilo y calidad

- Mantener TypeScript estricto.
- Evitar cambios no relacionados en el mismo PR.
- No subir secretos (`.env`, claves API, certificados).
- Mantener consistencia visual con el estilo azul del proyecto.

## Commits

Usa mensajes claros y cortos. Ejemplos:

- `feat: agregar boton de invitado en auth`
- `fix: corregir logout en web`
- `docs: actualizar guia OAuth`

## Reporte de bugs

Incluye:

- plataforma (`web`, `android`, `ios`)
- pasos para reproducir
- resultado esperado y actual
- logs o captura de error
