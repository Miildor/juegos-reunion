// ============================================================
//  El Impostor — banco de palabras por categoría.
//  El anfitrión elige qué categorías usar y puede agregar
//  palabras propias desde la pantalla de "Crear sala".
// ============================================================
window.IMP_CONFIG = {
  defaults: {
    impostores: 'auto',      // 'auto' = 1 hasta 7 jugadores, 2 desde 8
    impostorVeCategoria: true,
    segundosPistas: 180,     // 0 = sin límite
    segundosVotacion: 45
  },

  categorias: [
    { nombre: 'Comida mexicana', emoji: '🌮', palabras: [
      'Tacos al pastor', 'Pozole', 'Tamales', 'Enchiladas', 'Chilaquiles', 'Mole', 'Elote', 'Quesadilla',
      'Torta ahogada', 'Cabrito', 'Machacado', 'Menudo', 'Sopes', 'Gorditas', 'Tostadas', 'Flautas',
      'Birria', 'Carne asada', 'Pan de muerto', 'Churros', 'Esquites', 'Cochinita pibil', 'Chiles en nogada', 'Barbacoa'
    ] },
    { nombre: 'Cosas de la casa', emoji: '🏠', palabras: [
      'Refrigerador', 'Microondas', 'Sillón', 'Almohada', 'Control remoto', 'Licuadora', 'Espejo', 'Lavadora',
      'Escoba', 'Cortinas', 'Ventilador', 'Tostador', 'Plancha', 'Colchón', 'Regadera', 'Foco',
      'Tapete', 'Despertador', 'Cafetera', 'Cobija', 'Sartén', 'Llaves', 'Cargador', 'Bote de basura'
    ] },
    { nombre: 'Lugares', emoji: '📍', palabras: [
      'Playa', 'Aeropuerto', 'Hospital', 'Gimnasio', 'Cine', 'Supermercado', 'Escuela', 'Iglesia',
      'Antro', 'Estadio', 'Biblioteca', 'Hotel', 'Oxxo', 'Gasolinera', 'Parque de diversiones', 'Museo',
      'Zoológico', 'Banco', 'Cárcel', 'Farmacia', 'Panadería', 'Salón de fiestas', 'Plaza comercial', 'Tianguis'
    ] },
    { nombre: 'Animales', emoji: '🐶', palabras: [
      'Perro', 'Gato', 'Jirafa', 'Pingüino', 'Tiburón', 'Águila', 'Ajolote', 'Elefante',
      'Cocodrilo', 'Delfín', 'Caballo', 'Mapache', 'Tortuga', 'Pulpo', 'León', 'Koala',
      'Murciélago', 'Flamenco', 'Serpiente', 'Abeja', 'Chango', 'Búho', 'Tlacuache', 'Cucaracha'
    ] },
    { nombre: 'Profesiones', emoji: '👷', palabras: [
      'Doctor', 'Policía', 'Bombero', 'Maestro', 'Chef', 'Piloto', 'Dentista', 'Abogado',
      'Influencer', 'Mecánico', 'Taxista', 'Astronauta', 'Veterinario', 'Barbero', 'Mesero', 'Payaso',
      'Programador', 'Fotógrafo', 'DJ', 'Albañil', 'Enfermera', 'Futbolista', 'Youtuber', 'Tatuador'
    ] },
    { nombre: 'Deportes y juegos', emoji: '⚽', palabras: [
      'Futbol', 'Básquetbol', 'Box', 'Natación', 'Tenis', 'Béisbol', 'Lucha libre', 'Golf',
      'Ciclismo', 'Voleibol', 'Karate', 'Ajedrez', 'Pádel', 'Boliche', 'Patinaje', 'Surf',
      'Esquí', 'Futbol americano', 'Atletismo', 'Dominó', 'Lotería', 'Billar', 'Gotcha', 'Escalada'
    ] },
    { nombre: 'Navidad y posadas', emoji: '🎄', palabras: [
      'Piñata', 'Rosca de Reyes', 'Ponche', 'Villancico', 'Nacimiento', 'Santa Claus', 'Esfera', 'Aguinaldo',
      'Intercambio', 'Pastorela', 'Luces navideñas', 'Árbol de Navidad', 'Bolo', 'Reno', 'Muérdago', 'Calcetín navideño',
      'Regalos', 'Peregrinos', 'Buñuelos', 'Tamalada', 'Cena de Nochebuena', 'Chocolate caliente', 'Corona de adviento', 'Mandarinas'
    ] },
    { nombre: 'Fiesta', emoji: '🎉', palabras: [
      'Karaoke', 'Bola disco', 'Cerveza', 'Tequila', 'Hielera', 'Bocina', 'Globos', 'Pastel',
      'Mesa de dulces', 'Pista de baile', 'Cruda', 'Selfie', 'Brindis', 'Shots', 'Michelada', 'After',
      'Cadenero', 'Fotomatón', 'Confeti', 'Banda', 'Botana', 'Disfraz', 'Guacamole', 'Fogata'
    ] },
    { nombre: 'Apps y tecnología', emoji: '📱', palabras: [
      'WhatsApp', 'TikTok', 'Instagram', 'Netflix', 'Spotify', 'Uber', 'Google Maps', 'YouTube',
      'ChatGPT', 'Mercado Libre', 'Amazon', 'Rappi', 'Tinder', 'Waze', 'Audífonos', 'Smartwatch',
      'Laptop', 'Wi-Fi', 'Batería portátil', 'Emoji', 'Palo de selfie', 'PlayStation', 'Nintendo Switch', 'Bluetooth'
    ] },
    { nombre: 'Películas y series', emoji: '🎬', palabras: [
      'Titanic', 'Harry Potter', 'Toy Story', 'Coco', 'Shrek', 'Stranger Things', 'Los Simpson', 'El Chavo del 8',
      'Star Wars', 'Jurassic Park', 'Frozen', 'Avengers', 'Breaking Bad', 'La Casa de Papel', 'Rápidos y furiosos', 'Barbie',
      'El Rey León', 'Juego de Tronos', 'Spider-Man', 'Merlina', 'Intensamente', 'Volver al futuro', 'Friends', 'Batman'
    ] },
    { nombre: 'Ropa y accesorios', emoji: '👕', palabras: [
      'Lentes de sol', 'Gorra', 'Sudadera', 'Tenis', 'Corbata', 'Bufanda', 'Chamarra', 'Pijama',
      'Traje de baño', 'Botas', 'Cinturón', 'Reloj', 'Mochila', 'Calcetines', 'Vestido', 'Smoking',
      'Sombrero', 'Chanclas', 'Guantes', 'Aretes', 'Bolsa', 'Jersey', 'Uniforme', 'Paraguas'
    ] },
    { nombre: 'Muy México', emoji: '🇲🇽', palabras: [
      'Mariachi', 'Día de Muertos', 'Frida Kahlo', 'Chichén Itzá', 'Agave', 'Cerro de la Silla', 'Xochimilco', 'Grito de Independencia',
      'Papel picado', 'Catrina', 'Alebrije', 'Sombrero de charro', 'Teotihuacán', 'Cancún', 'Metro de la CDMX', 'Fundidora',
      'Peso mexicano', 'Chapulines', 'Huapango', 'Rebozo', 'Talavera', 'Chicharrón', 'Charrería', 'Voladores de Papantla'
    ] }
  ]
};
