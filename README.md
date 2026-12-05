# 🎉 Juegos para la reunión

Portal de juegos para reuniones de amigos: la pantalla (Mac/TV/proyector) muestra el juego y todos participan desde su celular escaneando un QR. Sitio 100 % estático, publicado con GitHub Pages.

## Juegos

| Juego | Carpeta | Descripción |
|---|---|---|
| 🤔 ¿Quién es más probable…? | `games/quien-es-mas-probable/` | Votación por pregunta, resultados en vivo y ranking final de "títulos". |
| 🕵️ El Impostor | `games/impostor/` | Todos reciben la misma palabra secreta menos el impostor; pistas, votación y marcador por puntos. |

## Estructura

```
index.html                      ← portal (selector de juegos)
lib/
  mqtt.min.js, qrcode.js        ← librerías de terceros
  party-core.js                 ← motor compartido: conexión, sala, QR, utilidades
  party.css                     ← estilos base compartidos
games/
  quien-es-mas-probable/
    index.html
    css/styles.css
    js/config.js                ← jugadores, preguntas, tiempos
    js/app.js
  impostor/
    index.html
    css/impostor.css
    js/config.js                ← categorías y palabras
    js/app.js
```

## Agregar un juego nuevo

1. Crea `games/<nombre-del-juego>/` con su `index.html`.
2. Carga `../../lib/mqtt.min.js`, `../../lib/qrcode.js`, `../../lib/party-core.js` y `../../lib/party.css` (ver `games/impostor/` como ejemplo).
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

## El Impostor — cómo jugar

1. **Anfitrión:** **📺 Crear sala** → elige categorías de palabras (12 incluidas, 288 palabras), agrega palabras propias si quieres, número de impostores (automático: 1 hasta 7 jugadores, 2 desde 8), si el impostor ve la categoría, y los tiempos de pistas y votación.
2. Todos entran con el QR o el código (mínimo 3 jugadores). Cierra la entrada con 🔒 cuando estén todos.
3. Cada ronda:
   - **Palabra secreta:** cada quien mantiene presionada la tarjeta en su celular para verla y toca "Ya la vi". El impostor ve "Eres el impostor" (y la categoría, si está activado).
   - **Pistas:** la pantalla muestra el orden de turnos (nunca empieza un impostor). Cada quien dice en voz alta UNA palabra relacionada.
   - **Votación:** todos votan desde su celular quién es el impostor.
   - **Última oportunidad:** si atrapan al impostor, puede salvarse adivinando la palabra entre 8 opciones.
4. Puntos: civiles que ganan +1 (+1 extra si votaron por el impostor); impostor que no es descubierto +3; impostor que se salva adivinando +2. Empate en la votación = gana el impostor.
5. Teclas: **Espacio / →** avanzar · **L** cerrar/abrir entrada · **F** pantalla completa · 🏁 terminar y ver marcador.

### Notas
- El tiempo real usa brokers MQTT públicos (HiveMQ, EMQX, Mosquitto) sobre WebSocket; no requiere servidor ni cuentas. Los mensajes no están cifrados de extremo a extremo: está bien para una fiesta, no para nada confidencial.
- Las salas no se listan en ningún lado: solo se entra con el código o el QR.
- Los paquetes de preguntas de `js/config.js` son públicos (el repo es público); las preguntas que escribe cada anfitrión se quedan en su navegador.
- Probar con broker propio: `?broker=wss://tu-broker:puerto/mqtt`.
- Librerías en `lib/`: MQTT.js (MIT) y qrcode-generator (MIT).
