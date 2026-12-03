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

1. **Anfitrión:** abre el juego → **📺 Crear sala** → configura:
   - Nombre del evento (opcional).
   - Jugadores: escribe la lista **o déjala vacía** para que cada quien escriba su nombre al entrar.
   - Preguntas: escríbelas, carga un paquete (😄 Clásicas, 🌶️ Picantes), importa un `.txt` o exporta las tuyas.
   - Segundos por pregunta, mezclar, votar por uno mismo.
   La configuración se guarda solo en el navegador del anfitrión.
2. Todos escanean el QR (o escriben el código de 4 letras) y entran.
3. Cuando ya estén todos, cierra la entrada con el **🔒 candado** (o tecla **L**) para que nadie más se pueda meter.
4. Teclas: **Espacio / →** avanzar · **R** revelar · **V** quién votó por quién · **L** cerrar/abrir entrada · **F** pantalla completa.
5. Para sacar a alguien del lobby: pasa el mouse sobre su nombre y presiona **×**.
6. Si la pantalla se recarga: **↩️ Continuar sala**. Los celulares se reconectan solos.

### Notas
- El tiempo real usa brokers MQTT públicos (HiveMQ, EMQX, Mosquitto) sobre WebSocket; no requiere servidor ni cuentas. Los mensajes no están cifrados de extremo a extremo: está bien para una fiesta, no para nada confidencial.
- Las salas no se listan en ningún lado: solo se entra con el código o el QR.
- Los paquetes de preguntas de `js/config.js` son públicos (el repo es público); las preguntas que escribe cada anfitrión se quedan en su navegador.
- Probar con broker propio: `?broker=wss://tu-broker:puerto/mqtt`.
- Librerías en `lib/`: MQTT.js (MIT) y qrcode-generator (MIT).
