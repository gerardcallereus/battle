// Banco GIGANTE de frases cómicas, alocadas y conversaciones entre enemigos y jugador

function pickRandom(arr) {
  if (!arr || arr.length === 0) return '';
  return arr[Math.floor(Math.random() * arr.length)];
}

// ==================== 1. CONVERSACIONES ENTRE DOS GUARDIAS EN CALMA ====================
export const ENEMY_CONVERSATIONS = [
  ['Oye Hans, ¿por qué guardamos un águila gigante que brilla?', 'No preguntes, el último que preguntó ahora limpia minas con los pies.'],
  ['¿Quién puso barriles rojos explosivos junto a mi litera?', 'El arquitecto dijo que daba "ambiente acogedor".'],
  ['¿Tú crees que somos los malos de la película?', '¡Qué va! Solo vivimos en un castillo siniestro lleno de láseres.'],
  ['Tengo hambre... ¿qué hay hoy en el comedor?', 'Chucrut sorpresa. La sorpresa es que es de la semana pasada.'],
  ['Si entra un comando aliado, yo me hago el muerto.', '¡Buena idea! Yo le pido un autógrafo y me voy a casa.'],
  ['Mi primo trabaja en un juego de plataformas y solo camina a la izquierda.', 'Qué suerte, aquí hay que vigilar en 360 grados.'],
  ['¿Has visto mi bocadillo de salchicha? Estaba sobre el C4.', 'Eh... creo que se lo ha comido el perro del sargento.'],
  ['Oye, ¿esas paredes con grietas gigantes son seguras?', 'Totalmente, mientras nadie estornude cerca con dinamita.'],
  ['Llevo tres horas mirando este pasillo vacío.', '¡Pues no parpadees, que igual el pasillo intenta escapar!'],
  ['¿Por qué dejamos cofres llenos de bazookas por todo el castillo?', 'Por si perdemos las llaves del armario, hombre.'],
  ['Me aprieta el casco en las ideas.', 'Tranquilo, tampoco tenías muchas de serie.'],
  ['Dicen que un solo espía voló cuatro castillos ayer.', 'Bah, leyendas urbanas. Seguro que eran castillos de cartón.'],
  ['¿Cuánto nos pagan la hora extra de guardia nocturna?', '¿A ti te pagan? A mí me dan cupones para bigotes postizos.'],
  ['Si suena la alarma, ¿corremos hacia los tiros o al revés?', 'Yo corro en círculos gritando, siempre impresiona al oficial.'],
  ['Juraría que el armario del pasillo acaba de toser.', 'Será carcoma con bronquitis, ni caso.'],
  ['¿Para qué queremos cámaras 360 si nadie mira los monitores?', '¡En la tele del búnker están poniendo fútbol, chaval!'],
  ['Oye Klaus, ¿tú sabes nadar con 40 kilos de munición encima?', 'Solo hacia abajo, pero con muchísimo estilo.'],
  ['Mi madre quería que fuera pastelero en Viena.', 'Pues tus granadas parecen magdalenas bastante duras.'],
  ['¿Por qué el núcleo del Águila tiene barra de vida?', 'Cosas de ingeniería alemana avanzada, no lo entenderías.'],
  ['Si ves un pato de goma haciendo cuac... NO te acerques.', '¡Pero si son monísimos! ¿Qué podría salir mal?'],
  ['¿Quién dejó tarjetas de acceso en los bolsillos de los oficiales?', 'Protocolo ISO-1944 de villanos despistados.'],
  ['He oído que el espía ni siquiera usa ratón para apuntar.', '¡Madre mía, juega con puro teclado! ¡Estamos perdidos!'],
  ['Este pasillo parece un laberinto del Ikea.', 'Sí, entré a por munición y compré dos macetas y una estantería.'],
  ['¿Te toca limpiar la jaula de los drones mañana?', 'Prefiero peinar al pastor alemán con un filete en la mano.'],
  ['¿Crees que detrás de ese muro agrietado hay una sala secreta?', 'No sé, nunca hemos tenido presupuesto para puertas normales.'],
  ['Oye, si nos disparan, ¿el seguro cubre agujeros de bala?', 'Solo si te dan de lunes a jueves en horario de oficina.'],
  ['Ayer soñé que éramos píxeles en una pantalla.', 'Deja de beber el líquido verde del químico, Fritz.'],
  ['¿Por qué hay macetas bonitas en medio de un búnker militar?', 'Feng Shui táctico. Equilibra el chakra de las ametralladoras.'],
  ['Si apagan la luz del sector, yo me pido abrazar la torreta.', 'Ni hablar, la torreta cuando se asusta dispara sola.'],
  ['¿Has probado a esconderte dentro de un armario?', 'No, el mes pasado había tres espías jugando al póker dentro.'],
];

// ==================== 2. FRASES EN CALMA POR CLASE Y BIOMA ====================
export const ENEMY_BIOME_IDLE = {
  SNOW: [
    '¡Tengo los bigotes congelados en ángulo recto!',
    '¿Quién construye una fortaleza en el polo sin calefacción?',
    'No siento los dedos del gatillo... bueno, así disparo sin culpa.',
    '¡Si veo un pingüino armado me rindo directamente!',
  ],
  DESERT: [
    'Tengo arena hasta en el carnet militar...',
    '¡Un espejismo! Ah no, es Otto que también es feo de lejos.',
    '¿Quién eligió uniforme de lana gruesa para el desierto?',
    'Cambiaría mi fusil por medio vaso de limonada fresquita.',
  ],
  JUNGLE: [
    '¡Un mosquito acaba de llevarse mi cantimplora!',
    'Si las plantas empiezan a hablar, yo dimito.',
    'Humedad del 200%, mi rifle tiene musgo en la mirilla.',
    '¿Eso fue una serpiente o el cordón de mi bota?',
  ],
  FOREST: [
    'Odio el Bosque Negro, detrás de cada pino parece haber un comando.',
    '¿Habéis oído un búho... o un silenciador con plumas?',
    'Qué paz, pajaritos, árboles y tres toneladas de C4.',
  ],
  MOUNTAIN: [
    '¡Con este vértigo y me ponen a vigilar en la cumbre!',
    'Aquí arriba el eco repite mis tonterías tres veces... veces... veces.',
    'Cuidado con resbalar, que la caída dura dos créditos finales.',
  ],
  EARTH: [
    'Barro en las botas, barro en el casco, barro en la sopa...',
    'Estas trincheras necesitan urgentemente una alfombra persa.',
    'Huele a pólvora y a calcetín húmedo de batallón.',
  ],
  CASTLE: [
    'Este castillo gótico da yuyu hasta a los que trabajamos aquí.',
    'Seguro que el conde Drácula cobra alquiler al alto mando.',
    'Tanta alfombra roja y luego no nos dejan pisarla con botas.',
  ],
};

export const ENEMY_CLASS_IDLE = {
  DOG: [
    '¡Guau! (Traducción: huelo salchichas y traición)',
    'Grrr... ¿dónde enterré aquel hueso antitanque?',
    '*Olfatea el aire* Huele a protagonista a 40 metros...',
    '¡Guau guau! (Si muerdo al intruso me dan doble pienso)',
  ],
  DRONE: [
    'BIP-BUP. BUSCANDO INTRUSOS... Y WIFI GRATIS.',
    'Zzzzzt... Odio volar sobre sacos terreros, me da mareo.',
    'PROCESANDO: ¿SOY UNA TOSTADORA CON HÉLICES?',
    'BATERÍA AL 99%. GANAS DE TRABAJAR AL 2%.',
  ],
  CAMERA: [
    '*Clic-zzzz* Nadie me limpia la lente desde 1940...',
    'Izquierda... derecha... qué mareo de cuello mecánico.',
    'Grabando en gloriosos 14 píxeles por segundo.',
  ],
  CAM_360: [
    'DOMO 360: Lo veo TODO... menos lo que tengo justo encima.',
    'Pulso radar activo... recargando... ¡no paséis mientras parpadeo!',
  ],
  CAM_ROT360: [
    '¡Wiiii! ¡Dando vueltas sin parar como un tiovivo!',
    '360 grados de mareo continuo... voy a vomitar tornillos.',
  ],
  CAM_RAIL_H: [
    'Chucu-chucu por mi raíl horizontal, ¡pasajeros al tren!',
    'Izquierda, derecha, izquierda... soy el limpiaparabrisas del pasillo.',
  ],
  CAM_RAIL_V: [
    'Subiendo... bajando... ¡parezco un ascensor con prismáticos!',
    'Arriba y abajo todo el día por este raíl mal engrasado.',
  ],
  FLAMER: [
    '¿Alguien quiere barbacoa? ¡Traigo el gas a presión!',
    'Nota mental: NO rascarse la espalda con el soplete encendido.',
    'Espero que este tanque rojo de la espalda no sea explosivo... jeje.',
  ],
  BAZOOKA: [
    '¿Un bazooka para interiores? ¡Claro que sí, qué puede fallar!',
    'Pesa tanto este tubo que tengo un hombro tres pisos más bajo.',
    'El médico dijo: "nada de cohetes en pasillos estrechos". ¡Ja!',
  ],
  SNIPER: [
    'Veo una hormiga a 300 metros... lleva casco diminuto.',
    'Paciencia de francotirador... uy, me pica la nariz.',
    'Mi láser rojo decora todo el pasillo, súper discreto.',
  ],
  MEDIC: [
    '¡Tengo tiritas, mercromina y morfina de dudosa caducidad!',
    'Por favor, no os dejéis disparar todos a la vez, que no doy abasto.',
    '¡Recuerda: si te vuela un bazooka, tómate un ibuprofeno!',
  ],
  CHEMIST: [
    'Mezclo el tubo verde con el amarillo y... ¡uy, quema el suelo!',
    'Con esta máscara de gas se me empañan las gafas cada dos pasos.',
    '¡Perfume "Eau de Trinchera Tóxica", nueva fragancia!',
  ],
  TESLA_TROOPER: [
    '¡Bzzzt! ¡Se me erizan hasta los pelos de las cejas!',
    'Soy básicamente un enchufe enfadado con patas.',
    'No me toquéis la armadura que doy calambrazo gratis.',
  ],
  MORTAR: [
    'Parábola calculada a ojo... ¡más o menos caerá por allí!',
    '¿Morteros dentro de un techo? ¡La física aquí es opcional!',
  ],
  ASSASSIN: [
    'Soy la sombra... la noche... uy, me he tropezado con una silla.',
    'Nadie me ve con mis gafas verdes súper cantosas.',
  ],
  ENGINEER: [
    'Si algo falla, le doy dos martillazos y suelto un mini-dron.',
    'Mis pequeños drones son como palomas, pero con láser.',
  ],
  HEAVY: [
    'Detrás de esta puerta de nevera blindada no me entra ni el aire.',
    '¡Que nadie me flanquee, que girar este escudo cuesta media hora!',
  ],
  OFFICER: [
    '¡Firmes! ¡Que parezca que este laberinto tiene algún sentido!',
    'Llevo la tarjeta de la puerta en el bolsillo, ¡seguro que no se me cae!',
  ],
  WATCHTOWER: [
    '¡Desde aquí arriba veo hasta quién se escaquea en el baño!',
    '¡Qué foco tan potente, podría asar salchichas en la lente!',
  ],
};

// ==================== 3. REACCIONES DE ENEMIGOS EN COMBATE Y SIGILO ====================
export const ENEMY_LINES = {
  SUSPICIOUS: [
    '¿Eh? ¿Acaba de estornudar esa maceta?',
    '¿Quién anda ahí? ¡Tengo un arma y pésima puntería!',
    'Un momento... ¡esa sombra tenía botas militares!',
    '¿Hans, eres tú haciendo ruidos raros otra vez?',
    'Juraría que acabo de ver a alguien caminar de lado...',
    '¡Alto ahí, fantasma o lo que seas!',
    'Ese ruido no estaba en el manual del guardia...',
    'Voy a mirar, pero si es un comando me vuelvo corriendo.',
    '¿Una rata con casco? Voy a investigar...',
    'Mmm... mi sexto sentido de NPC me dice que hay jaleo.',
    '¿Quién ha movido un píxel por allí?',
    '¡Sal con las manos arriba o disparo al aire muy fuerte!',
  ],
  ALERT: [
    '¡INTRUSO! ¡ES EL LOCO QUE VUELA LAS PAREDES!',
    '¡ALARMA! ¡Disparad primero y preguntad en el siguiente nivel!',
    '¡Fuego a discreción, que nos quitan el aguinaldo!',
    '¡Mamá tenía razón, debí estudiar acordeón!',
    '¡Ahí está! ¡Y lleva diez cacharros en los bolsillos!',
    '¡A cubierto! ¡Tiene pinta de protagonista invencible!',
    '¡Que alguien llame a refuerzos, a mi madre o a un taxi!',
    '¡No dejéis que llegue al Águila brillante!',
    '¡Por el honor del presupuesto de defensa!',
    '¡Quieto parado o te lleno de plomo pixelado!',
    '¡Es él! ¡Escondeos detrás de algo que NO sea un barril rojo!',
    '¡Socorro, sabe esquivar haciendo volteretas!',
  ],
  LOST_TARGET: [
    'Bueno... se habrá evaporado. ¡Caso cerrado!',
    'Si no lo veo, legalmente ya no es mi problema.',
    'Habrá sido el viento... un viento con metralleta.',
    'Nada por aquí. Vuelvo a pensar en mi bocadillo.',
    '¡Ja! Seguro que huyó aterrorizado de mi bigote.',
    'Falsa alarma, chicos. Era solo mi imaginación hiperactiva.',
  ],
  EMP_HIT: [
    '¡BZZZT! ¡Veo a mi abuela la lavadora!',
    '¡ERROR 404: PUNTERÍA NO ENCONTRADA!',
    '¡Mis circuitos! ¡Reiniciando Windows 1944!',
    '¡Chispas! ¡Me han dejado en modo avión!',
  ],
  ON_FIRE: [
    '¡QUEMA, QUEMA! ¡MIS CEJAS DE COLECCIÓN!',
    '¡FUEGO! ¡¿Quién pidió guardia a la parrilla?!',
    '¡Ay ay ay, caliente caliente caliente!',
  ],
  HEALED: [
    '¡Gracias doc, ya casi no veo el túnel blanco!',
    '¡Como nuevo para volver a fallar todos los tiros!',
    '¡Qué pinchazo! ¡Eso escuece más que las balas!',
  ],
  MEDIC_CAST: [
    '¡Quieto, soldado, ahí va un chute de vitaminas dudosas!',
    '¡Resiste, que si mueres me toca rellenar papeleo!',
    '¡Medicina exprés! ¡No mires el tamaño de la aguja!',
  ],
  ENGINEER_DRONE: [
    '¡Vuela, pequeño dron, y hazme sentir orgulloso!',
    '¡Desplegando chatarra voladora asesina!',
  ],
  MORTAR_FIRE: [
    '¡Regalito aéreo en camino! ¡Mirad arriba!',
    '¡Correo urgente por encima del tabique!',
  ],
  DECOY_LURED: [
    '¿Un patito de goma en medio del búnker? ¡Qué mono, voy a verlo!',
    '¡Eh, ese pato me está mirando mal! ¡Voy a interrogarlo!',
    'Cuac... ¿desde cuándo tenemos división acuática?',
  ],
};

// ==================== 4. FRASES DEL JUGADOR (OPERATIVO) ====================
export const PLAYER_LINES = {
  LEVEL_START: {
    SNOW: [
      'Qué fresquito... ideal para romper un castillo helado.',
      'Nota mental: no lamer los postes metálicos de las cámaras.',
    ],
    DESERT: [
      'Arena, sol y nazis despistados. ¡Vamos allá!',
      'Espero que tengan aire acondicionado junto al Águila.',
    ],
    JUNGLE: [
      'Bienvenido a la jungla... traje repelente de mosquitos y C4.',
      'Mucho helecho y mucho búnker. Hora de podar.',
    ],
    FOREST: [
      'Un paseo nocturno por el Bosque Negro... con explosivos.',
      'Qué castillo tan mono. Voy a redecorarlo con agujeros.',
    ],
    MOUNTAIN: [
      'Bonitas vistas alpinas. ¡A desmontar ese Águila!',
      'Mal de altura cero, ganas de fiesta al cien.',
    ],
    EARTH: [
      'Barro hasta las orejas. Menos mal que estas botas son prestadas.',
      'Trincheras y laberintos... justo mi especialidad.',
    ],
    CASTLE: [
      'Otro castillo gótico. ¿Es que los alquilan por catálogo?',
      'Infiltración silenciosa... o explosiones gigantes, ya veremos.',
    ],
  },
  IDLE_RANDOM: [
    '¿Dónde habrán escondido la cafetera de este castillo?',
    'Caminar con las flechas y apuntar con WASD: pura elegancia.',
    'Espero haber apagado la plancha antes de saltar en paracaídas...',
    'Tanto pasillo y ni un solo cartel de "Salida de Emergencia".',
    'Si veo otro barril rojo, no respondo de mi dedo en la Q.',
    'Sigilo nivel ninja... mientras nadie mire hacia aquí.',
  ],
  ENTER_WARDROBE: [
    'Uf, huele a naftalina y a colonia barata de oficial...',
    'Narnia está rarísima este año.',
    'Aquí no me encuentra ni Hacienda. Pulso E cuando quiera salir.',
    'Qué abrigo tan feo tienen colgado aquí dentro...',
  ],
  EXIT_WARDROBE: [
    '¡Sorpresa! ¡Saliendo del armario táctico!',
    '¡Buh! ¡Soy el monstruo del ropero!',
    'Aire fresco por fin, casi me hago amigo de las polillas.',
  ],
  LOOT_WEAPON: [
    '¡Oh sí! ¡Papá Noel ha llegado con calibre grueso!',
    '¿Quién guarda esto aquí? ¡Bendita logística enemiga!',
    '¡Juguetito nuevo para la colección!',
    'Con esto el sigilo pasa a ser... completamente opcional.',
  ],
  LOOT_SKILL: [
    '¡Siento el cosquilleo de una nueva habilidad súper legal!',
    '¡Mejora táctica instalada! Ahora soy un 40% más peligroso.',
    '¿Ciencia experimental sin leer el prospecto? ¡Para adentro!',
  ],
  WALL_BREACH: [
    '¡Reforma integral sin licencia de obras!',
    '¡Toc, toc! ¡Soy el repartidor de puertas nuevas!',
    '¿Para qué buscar la llave teniendo dinamita?',
    '¡Concepto abierto! Mucha más luz en el salón.',
  ],
  RADIO_HACK: [
    '*Carraspea* "Aquí el general: todo en orden, id a merendar."',
    'Alarma cancelada. Les he puesto música de ascensor en la radio.',
    '¡Falsa alarma por radio, chicos, seguid durmiendo!',
  ],
  POWER_CUT: [
    '¡Ups! Se han fundido los plomos de las cámaras.',
    'A oscuras las cámaras ven menos que un topo con gafas de sol.',
  ],
  DUCK_THROWN: [
    '¡Ve, patito táctico, conquista sus corazones y luego explota!',
    'Cuac-cuac, amigos... tenéis tres segundos.',
  ],
  LOW_HP: [
    '¡Auch! Necesito tiritas o un inyector médico urgente...',
    'Vale, sangrar por siete sitios no estaba en el plan.',
    '¡Eh, cuidado con la chaqueta que es nueva!',
  ],
  MULTI_KILL: [
    '¡Limpieza de pasillo completada!',
    '¡Eso ha dolido hasta en los créditos!',
    '¡Strike! ¡Pleno en el corredor!',
    '¿Alguien más quiere un poco de diplomacia rápida?',
  ],
  EAGLE_DAMAGED: [
    '¡Ese pajarraco metálico ya está echando chispas!',
    '¡Un par de golpes más y adiós Núcleo del Águila!',
  ],
};

export function pickEnemyIdleLine(kind, biomeId) {
  if (ENEMY_CLASS_IDLE[kind] && (Math.random() < 0.65 || !ENEMY_BIOME_IDLE[biomeId])) {
    return pickRandom(ENEMY_CLASS_IDLE[kind]);
  }
  return pickRandom(ENEMY_BIOME_IDLE[biomeId] || ENEMY_BIOME_IDLE.CASTLE);
}

export function pickEnemyReaction(category) {
  return pickRandom(ENEMY_LINES[category] || []);
}

export function pickPlayerLine(category, biomeId = 'CASTLE') {
  if (category === 'LEVEL_START') {
    const arr = PLAYER_LINES.LEVEL_START[biomeId] || PLAYER_LINES.LEVEL_START.CASTLE;
    return pickRandom(arr);
  }
  return pickRandom(PLAYER_LINES[category] || []);
}

export function pickConversationPair() {
  return pickRandom(ENEMY_CONVERSATIONS);
}
