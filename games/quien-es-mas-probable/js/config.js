// ============================================================
//  Configuración por defecto (también se puede editar desde la
//  pantalla de la sala, en "⚙️ Ajustes").
// ============================================================
window.QMP_DEFAULTS = {
  jugadores: [
    "Erik", "Magdis", "Sofia", "Juanqui", "Andy", "Beto",
    "David", "Mike", "Ramiro", "Hilary", "Maleny", "Kathia"
  ],

  segundosPorPregunta: 25,
  mezclarPreguntas: true,
  permitirVotarPorSiMismo: true,

  preguntas: [
    "¿Quién es más probable que se una a un culto?",
    "¿Quién es más probable que se duerma primero?",
    "¿Quién es más probable que se desconecte en el transcurso de la posada?",
    "¿Quién es más probable que vomite primero?",
    "¿Quién es más probable que tenga un sugar mommy/daddy?",
    "¿Quién está en el chat pero nunca responde?",
    "Si recibieras una llamada diciendo que alguien está en la cárcel, ¿en quién pensarías?",
    "¿Quién sería la última persona a la que le confiarías tu teléfono desbloqueado?",
    "¿Qué amigo se sabe más secretos?",
    "¿Quién es la/el más hambrient@ del grupo?",
    "¿Quién es el más funable?",
    "¿Quién es más impuntual?",
    "¿Quién es el más alcohólic@?",
    "¿Quién es el más peleoner@?",
    "¿Quién es más dramátic@?",
    "¿Quién llega sin ser invitad@?",
    "¿Quién es más frí@?",
    "¿Quién es más amoros@?",
    "¿Quién tiene más ganado?",
    "¿Quién es más coquet@?",
    "¿Quién tiene cara de inocente y es bandid@?",
    "¿Quién es más musti@?",
    "¿Quién regresaría con su ex?",
    "¿Quién es más celos@?",
    "¿Quién se transforma con el alcohol?",
    "¿Quién es más probable que se case primero?",
    "¿Quién es más probable que tenga fetiches raros?",
    "¿Quién es más probable que cree una religión basada en sí mism@?",
    "¿Quién se portó más mal este año?",
    "¿Quién es más probable que tenga videos XXX suyos?",
    "¿Quién cae mejor?",
    "¿Quién es más probable que bese en la primera cita?",
    "¿Quién es más mentiros@?",
    "¿Quién tiene más pegue?",
    "¿Quién se emputa por todo?",
    "¿Quién es más mala copa?",
    "¿A quién no le confiarías un secreto?",
    "¿Quién es más probable que salga con alguien de su mismo sexo?"
  ],

  // Servidores públicos de tiempo real (MQTT sobre WebSocket).
  // La pantalla usa el primero que responda y lo pasa en el QR.
  brokers: [
    "wss://broker.hivemq.com:8884/mqtt",
    "wss://broker.emqx.io:8084/mqtt",
    "wss://test.mosquitto.org:8081/mqtt"
  ]
};
