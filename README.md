# 🎉 Juegos para la reunión

Portal de juegos para reuniones de amigos: la pantalla (Mac/TV/proyector) muestra el juego y todos participan desde su celular escaneando un QR. Sitio 100 % estático, publicado con GitHub Pages.

## Juegos

| Juego | Carpeta | Descripción |
|---|---|---|
| 🤔 ¿Quién es más probable…? | `games/quien-es-mas-probable/` | Votación por pregunta, resultados en vivo y ranking final de "títulos". |

## Estructura

```
index.html                      ← portal (selector de juegos)
lib/                            ← librerías compartidas (MQTT.js, qrcode-generator)
games/
  quien-es-mas-probable/
    index.html
    css/styles.css
    js/config.js                ← jugadores, preguntas, tiempos
    js/app.js
```

## Agregar un juego nuevo

1. Crea `games/<nombre-del-juego>/` con su `index.html`.
2. Usa las librerías compartidas con rutas relativas: `../../lib/mqtt.min.js`.
3. Agrega una tarjeta en el `index.html` de la raíz (copia la existente).

## Publicar (GitHub Pages)

Settings → Pages → Source: **Deploy from a branch** → `main` / `(root)` → Save.
Queda en `https://<usuario>.github.io/<repo>/`.

## ¿Quién es más probable…? — cómo jugar

1. En la Mac abre el juego → **📺 Crear sala (pantalla)** → **F** para pantalla completa.
2. Todos escanean el QR (o escriben el código de 4 letras) y eligen su nombre.
3. Teclas: **Espacio / →** avanzar · **R** revelar · **V** quién votó por quién · **F** pantalla completa.
4. **⚙️ Ajustes** en el lobby: nombres, preguntas, segundos, mezclar, votar por uno mismo.
5. Si alguien eligió mal su nombre: pasa el mouse sobre él en el lobby y presiona **×**.
6. Si la Mac se recarga: **↩️ Continuar sala**. Los celulares se reconectan solos.

### Notas
- El tiempo real usa brokers MQTT públicos (HiveMQ, EMQX, Mosquitto) sobre WebSocket; no requiere servidor ni cuentas. Los mensajes no están cifrados de extremo a extremo: está bien para una fiesta, no para nada confidencial.
- Como el repo es público, las preguntas de `js/config.js` son visibles. Si prefieres, déjalas genéricas y pega las reales desde ⚙️ Ajustes (se guardan solo en ese navegador).
- Probar con broker propio: `?broker=wss://tu-broker:puerto/mqtt`.
- Librerías en `lib/`: MQTT.js (MIT) y qrcode-generator (MIT).
