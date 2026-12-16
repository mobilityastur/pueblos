const CLAVE_IDIOMA = "pueblos-idioma";
let idiomaActual = leerIdioma();

function leerIdioma() {
  try {
    const v = localStorage.getItem(CLAVE_IDIOMA);
    return v === "es" || v === "ast" ? v : "ast";
  } catch {
    return "ast";
  }
}

export function getIdioma() {
  return idiomaActual;
}

export function setIdioma(lang) {
  idiomaActual = lang === "es" ? "es" : "ast";
  try {
    localStorage.setItem(CLAVE_IDIOMA, idiomaActual);
  } catch {
    /* ensin almacenamientu */
  }
  return idiomaActual;
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

export function normalizar(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘`´]/g, "'")
    .toLowerCase();
}

export function nombreMostrado(c, nombresAst = null) {
  if (!c) return "";
  const ast = (nombresAst && nombresAst[c.nombre]) || c.nombreAst || c.nombre;
  return idiomaActual === "es" ? (c.nombre || ast || "") : (ast || c.nombre || "");
}

export function nombreSecundario(c, nombresAst = null) {
  if (!c) return "";
  const ast = (nombresAst && nombresAst[c.nombre]) || c.nombreAst || c.nombre;
  const es = c.nombre || "";
  if (!ast || !es || ast === es) return "";
  return idiomaActual === "es" ? ast : es;
}

export const CIELO_POR_CODIGO = {
  11: { ast: "Despexáu", es: "Despejado" },
  12: { ast: "Poco ñuboso", es: "Poco nuboso" },
  13: { ast: "Intervalos ñubosos", es: "Intervalos nubosos" },
  14: { ast: "Ñuboso", es: "Nuboso" },
  15: { ast: "Mui ñuboso", es: "Muy nuboso" },
  16: { ast: "Cubiertu", es: "Cubierto" },
  17: { ast: "Ñubes altes", es: "Nubes altas" },
  23: { ast: "Intervalos ñubosos con lluvia", es: "Intervalos nubosos con lluvia" },
  24: { ast: "Ñuboso con lluvia", es: "Nuboso con lluvia" },
  25: { ast: "Mui ñuboso con lluvia", es: "Muy nuboso con lluvia" },
  26: { ast: "Cubiertu con lluvia", es: "Cubierto con lluvia" },
  33: { ast: "Intervalos ñubosos con ñeve", es: "Intervalos nubosos con nieve" },
  34: { ast: "Ñuboso con ñeve", es: "Nuboso con nieve" },
  35: { ast: "Mui ñuboso con ñeve", es: "Muy nuboso con nieve" },
  36: { ast: "Cubiertu con ñeve", es: "Cubierto con nieve" },
  43: { ast: "Intervalos ñubosos con orbayu", es: "Intervalos nubosos con lluvia escasa" },
  44: { ast: "Ñuboso con orbayu", es: "Nuboso con lluvia escasa" },
  45: { ast: "Mui ñuboso con orbayu", es: "Muy nuboso con lluvia escasa" },
  46: { ast: "Cubiertu con orbayu", es: "Cubierto con lluvia escasa" },
  51: { ast: "Intervalos ñubosos con tormenta", es: "Intervalos nubosos con tormenta" },
  52: { ast: "Ñuboso con tormenta", es: "Nuboso con tormenta" },
  53: { ast: "Mui ñuboso con tormenta", es: "Muy nuboso con tormenta" },
  54: { ast: "Cubiertu con tormenta", es: "Cubierto con tormenta" },
  61: { ast: "Intervalos ñubosos con tormenta y orbayu", es: "Intervalos nubosos con tormenta y lluvia escasa" },
  62: { ast: "Ñuboso con tormenta y orbayu", es: "Nuboso con tormenta y lluvia escasa" },
  63: { ast: "Mui ñuboso con tormenta y orbayu", es: "Muy nuboso con tormenta y lluvia escasa" },
  64: { ast: "Cubiertu con tormenta y orbayu", es: "Cubierto con tormenta y lluvia escasa" },
  71: { ast: "Intervalos ñubosos con ñeve escasa", es: "Intervalos nubosos con nieve escasa" },
  72: { ast: "Ñuboso con ñeve escasa", es: "Nuboso con nieve escasa" },
  73: { ast: "Mui ñuboso con ñeve escasa", es: "Muy nuboso con nieve escasa" },
  74: { ast: "Cubiertu con ñeve escasa", es: "Cubierto con nieve escasa" },
  81: { ast: "Borrina", es: "Niebla" },
  82: { ast: "Bruma", es: "Bruma" },
  83: { ast: "Calima", es: "Calima" },
};

export function descripcionCielo(cielo) {
  if (!cielo) return "";
  const cod = parseInt(String(cielo.c || cielo.codigoCielo || ""), 10);
  if (CIELO_POR_CODIGO[cod]) return CIELO_POR_CODIGO[cod][idiomaActual];
  return String(cielo.d || cielo.cielo || "").trim();
}

export const TEXTOS = {
  ast: {
    tituloDoc: "Pueblos d’Asturies",
    tituloHtml: 'Pueblos <em>d’Asturies</em>',
    cargando: "Cargando previsión…",
    sinDatos: "Ensin datos tovía",
    sinMapa: "Nun se pudo cargar el mapa.",
    errorDatos: "Nun se pudieron cargar los datos. Reintentamos nun momentu.",
    offlineAviso: "Ensin conexón · últimos datos guardaos",
    pistaPellizcar: "pellizca’l mapa p’acercar",
    estadoAct: ({ con, total, hora, pista, offline }) =>
      `${con} de ${total} conceyos · anováu a les ${hora}${pista ? ` · ${pista}` : ""}${offline ? ` · ${offline}` : ""}`,
    modoAria: "Colorear el mapa por",
    modos: { temp: "Temperatura", max: "Máx. güei", cielo: "Cielu", lluvia: "Lluvia" },
    mapaAria: "Mapa de conceyos d’Asturies",
    reencuadrarAria: "Ver toa Asturies",
    buscarPlaceholder: "Gueta un conceyu…",
    buscarAria: "Guetar conceyu",
    borrarAria: "Esborrar gueta",
    filtrosAria: "Filtros de conceyos",
    filtros: { todos: "Toos", webcam: "Con webcam", costa: "Costa", interior: "Interior", montana: "Montaña" },
    catsAria: "Categoríes de webcam",
    cats: {
      todas: "Toes",
      playa: "Sableres",
      puerto: "Puertos",
      montana: "Montaña",
      poblacion: "Poblaciones",
      rio: "Ríos",
    },
    catSingular: {
      playa: "Sablera",
      puerto: "Puertu",
      montana: "Montaña",
      poblacion: "Población",
      rio: "Ríu",
    },
    verTodos: (n) => `Ver los ${n} conceyos`,
    volverResumen: "Volver al resume",
    ningunCoincide: "Nengún conceyu coincide cola gueta o’l filtru.",
    creditos: "Tiempu: AEMET OpenData · Llendes: IGN (CC-BY 4.0) · Webcams: ábrense na so web d’orixe.",
    favoritosTitulo: "Los mios conceyos",
    favAnadir: "Añadir a favoritos",
    favQuitar: "Quitar de favoritos",
    diasCorto: ["Dom", "Llu", "Mar", "Mié", "Xue", "Vie", "Sáb"],
    diasLargo: ["Domingu", "Llunes", "Martes", "Miércoles", "Xueves", "Vienres", "Sábadu"],
    hoy: "Güei",
    manana: "Mañana",
    meses: ["xineru", "febreru", "marzu", "abril", "mayu", "xunu", "xunetu", "agostu", "setiembre", "ochobre", "payares", "avientu"],
    mesesCorto: ["xin", "feb", "mar", "abr", "may", "xun", "xul", "ago", "set", "och", "pay", "avi"],
    zonas: { costa: "Costa", interior: "Interior", montana: "Montaña" },
    leyendaMax: "máxima de güei",
    leyendaHora: (hh) => `prevista a les ${hh}:00`,
    leyendaLluvia: "probabilidá de lluvia agora",
    sinDatosCielo: "Ensin datos de cielu",
    cieloLeyenda: {
      despejado: "Despexáu",
      "despejado-noche": "Despexáu (nueche)",
      claros: "Poco ñuboso",
      "claros-noche": "Poco ñuboso (nueche)",
      nubes: "Ñubes",
      niebla: "Borrina",
      lluvia: "Lluvia",
      tormenta: "Tormenta",
      nieve: "Ñeve",
    },
    ahora: "Agora",
    proximasHoras: "Prósimes hores",
    proximosDias: "Prósimos díes",
    sinPrevision: "Tovía nun hai previsión pa esti conceyu.",
    sinPrevisionCorto: "ensin previsión",
    sinPrevisionAhora: "Ensin previsión pel momentu",
    webcamsTitulo: "Webcams en direutu",
    webcamsNota: (f) => `En direutu na web de ${f}; ábrese aparte.`,
    webcamsVacio: "Tovía nun tenemos nenguna webcam pública nesti conceyu.",
    webcamSingular: "webcam",
    webcamPlural: "webcams",
    cerrar: "Zarrar",
    aLas: "a les",
    enPunto: ":00",
    precipitacionPrev: "Precipitación prevista",
    probLluvia: "Probabilidá de lluvia",
    sinDato: "ensin datu",
    previsionElab: (f) => `Previsión AEMET ellaborada’l ${f}.`,
    fuenteAemet: "Fonte del tiempu: AEMET OpenData.",
    avisosTitulo: (n) => `⚠️ Avisos d’AEMET · ${n}`,
    avisoActivo: "Activu",
    verMenos: "Ver menos",
    verAvisos: (n) => `Ver los ${n} avisos`,
    fuenteMeteoalerta: "Fonte: AEMET Meteoalerta.",
    niveles: { rojo: "Bermeyu", naranja: "Naranxa", amarillo: "Mariellu" },
    fenomenos: {
      vientos: "Vientos",
      costeros: "Costeros",
      lluvias: "Lluvies",
      nevadas: "Ñevaes",
      tormentas: "Tormentes",
      nieblas: "Borrines",
      galernas: "Galernes",
      "temperaturas máximas": "Temperatures máximes",
      "temperaturas mínimas": "Temperatures mínimes",
      aludes: "Árgaes",
    },
    proximosDiasAst: "Prósimos díes n’Asturies",
    rangoMediaTitle: ({ mn, mx, ll }) => `Media d’Asturies: mínima ${mn}, máxima ${mx}, lluvia ${ll}`,
    pieDiasAst: "Mínima y máxima medies de los 78 conceyos; gota: probabilidá media de lluvia.",
    luzTitulo: (lugar) => `Lluz del día en ${lugar}`,
    amanece: "Amanez",
    anochece: "Escurez",
    horasLuz: "Hores de lluz",
    luzIgual: "Igual que ayeri.",
    luzDif: (min, menos) => `${min} min ${menos ? "menos" : "más"} que ayeri.`,
    ahoraAst: (h) => `Agora n’Asturies · ${h}`,
    lluviaCero: "Nun s’espera lluvia nesta hora en nengún conceyu.",
    lluviaToda: "Lluvia probable en toa Asturies nesta hora.",
    lluviaParcial: (n, total) => `Lluvia probable (50 % o más) en ${n} de ${total} conceyos.`,
    masCalido: "Más templáu",
    masFrio: "Más fríu",
    masLluvia: "Más lluvia",
    pieAhora: "Conceyos con probabilidá de lluvia del 50 % o más, per zona.",
    rangoAsturias: "Rangu n’Asturies",
    graf36Tit: "Prósimes 36 hores",
    graf36Aria: "Temperatura media prevista per zona nes prósimes 36 hores",
    graf36Resumen: ({ minM, cuandoMin, maxC, cuandoMax }) =>
      `Mínima na montaña de ${minM} (${cuandoMin}); na costa llégase a ${maxC} (${cuandoMax}).`,
    graf36Cuando: (dia, hh) => `${dia} a les ${hh} h`,
    graf36Pie: "Media de los conceyos de cada zona. Zona sombreada: nueche.",
    asturiasResumen: (mn, mx) => `Asturies ${mn} a ${mx}`,
    predAemetTit: "Predicción d’AEMET pa Asturies",
    paraHoy: "Pa güei",
    paraManana: "Pa mañana",
    elaboradaEl: (f) => `ellaborada’l ${f}`,
    fuente: "Fonte: AEMET.",
    normalTit: "Güei frente a lo normal",
    normalAhora: "Agora",
    normalMin: "Mínima",
    normalMax: "Máxima*",
    normalTag: "normal",
    normalPie: ({ hora, mes }) =>
      `Temperatures midíes güei n’estaciones d’AEMET (cabera, ${hora}). *Máxima de güei hasta agora. Diferencia cola media de mínimes y máximes de ${mes}, 1991–2020.`,
    montanaTit: "🏔️ Picos d’Europa güei",
    isocero: "Isoterma 0°",
    precipitacion: "Precipitación",
    verPredCompleta: "Ver predicción completa",
    cieloLbl: "Cielu",
    tempLbl: "Temperatures",
    vientoLbl: "Vientu",
    lugarCol: "Llugar",
    minCol: "Mín",
    maxCol: "Máx",
    sensCol: "Sensación",
    montanaPie: "Predicción de monte d’AEMET. Sensación: térmica mínima.",
    estaciones: { oviedo: "Uviéu", gijon: "Xixón", aeropuerto: "Aeropuertu" },
  },
  es: {
    tituloDoc: "Pueblos de Asturias",
    tituloHtml: 'Pueblos <em>d’Asturies</em>',
    cargando: "Cargando previsión…",
    sinDatos: "Sin datos todavía",
    sinMapa: "No se pudo cargar el mapa.",
    errorDatos: "No se pudieron cargar los datos. Reintentamos en un momento.",
    offlineAviso: "Sin conexión · últimos datos guardados",
    pistaPellizcar: "pellizca el mapa para acercar",
    estadoAct: ({ con, total, hora, pista, offline }) =>
      `${con} de ${total} concejos · actualizado a las ${hora}${pista ? ` · ${pista}` : ""}${offline ? ` · ${offline}` : ""}`,
    modoAria: "Colorear el mapa por",
    modos: { temp: "Temperatura", max: "Máx. hoy", cielo: "Cielo", lluvia: "Lluvia" },
    mapaAria: "Mapa de concejos de Asturias",
    reencuadrarAria: "Ver toda Asturias",
    buscarPlaceholder: "Busca un concejo…",
    buscarAria: "Buscar concejo",
    borrarAria: "Borrar búsqueda",
    filtrosAria: "Filtros de concejos",
    filtros: { todos: "Todos", webcam: "Con webcam", costa: "Costa", interior: "Interior", montana: "Montaña" },
    catsAria: "Categorías de webcam",
    cats: {
      todas: "Todas",
      playa: "Playas",
      puerto: "Puertos",
      montana: "Montaña",
      poblacion: "Poblaciones",
      rio: "Ríos",
    },
    catSingular: {
      playa: "Playa",
      puerto: "Puerto",
      montana: "Montaña",
      poblacion: "Población",
      rio: "Río",
    },
    verTodos: (n) => `Ver los ${n} concejos`,
    volverResumen: "Volver al resumen",
    ningunCoincide: "Ningún concejo coincide con la búsqueda o el filtro.",
    creditos: "Tiempo: AEMET OpenData · Límites: IGN (CC-BY 4.0) · Webcams: se abren en su web de origen.",
    favoritosTitulo: "Mis concejos",
    favAnadir: "Añadir a favoritos",
    favQuitar: "Quitar de favoritos",
    diasCorto: ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
    diasLargo: ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"],
    hoy: "Hoy",
    manana: "Mañana",
    meses: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
    mesesCorto: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
    zonas: { costa: "Costa", interior: "Interior", montana: "Montaña" },
    leyendaMax: "máxima de hoy",
    leyendaHora: (hh) => `prevista a las ${hh}:00`,
    leyendaLluvia: "probabilidad de lluvia ahora",
    sinDatosCielo: "Sin datos de cielo",
    cieloLeyenda: {
      despejado: "Despejado",
      "despejado-noche": "Despejado (noche)",
      claros: "Poco nuboso",
      "claros-noche": "Poco nuboso (noche)",
      nubes: "Nubes",
      niebla: "Niebla",
      lluvia: "Lluvia",
      tormenta: "Tormenta",
      nieve: "Nieve",
    },
    ahora: "Ahora",
    proximasHoras: "Próximas horas",
    proximosDias: "Próximos días",
    sinPrevision: "Todavía no hay previsión para este concejo.",
    sinPrevisionCorto: "sin previsión",
    sinPrevisionAhora: "Sin previsión por ahora",
    webcamsTitulo: "Webcams en directo",
    webcamsNota: (f) => `En directo en la web de ${f}; se abre aparte.`,
    webcamsVacio: "Todavía no tenemos una webcam pública para este concejo.",
    webcamSingular: "webcam",
    webcamPlural: "webcams",
    cerrar: "Cerrar",
    aLas: "a las",
    enPunto: ":00",
    precipitacionPrev: "Precipitación prevista",
    probLluvia: "Probabilidad de lluvia",
    sinDato: "sin dato",
    previsionElab: (f) => `Previsión AEMET elaborada el ${f}.`,
    fuenteAemet: "Fuente del tiempo: AEMET OpenData.",
    avisosTitulo: (n) => `⚠️ Avisos de AEMET · ${n}`,
    avisoActivo: "Activo",
    verMenos: "Ver menos",
    verAvisos: (n) => `Ver los ${n} avisos`,
    fuenteMeteoalerta: "Fuente: AEMET Meteoalerta.",
    niveles: { rojo: "Rojo", naranja: "Naranja", amarillo: "Amarillo" },
    fenomenos: {
      vientos: "Vientos",
      costeros: "Costeros",
      lluvias: "Lluvias",
      nevadas: "Nevadas",
      tormentas: "Tormentas",
      nieblas: "Nieblas",
      galernas: "Galernas",
      "temperaturas máximas": "Temperaturas máximas",
      "temperaturas mínimas": "Temperaturas mínimas",
      aludes: "Aludes",
    },
    proximosDiasAst: "Próximos días en Asturias",
    rangoMediaTitle: ({ mn, mx, ll }) => `Media de Asturias: mínima ${mn}, máxima ${mx}, lluvia ${ll}`,
    pieDiasAst: "Mínima y máxima medias de los 78 concejos; gota: probabilidad media de lluvia.",
    luzTitulo: (lugar) => `Luz del día en ${lugar}`,
    amanece: "Amanece",
    anochece: "Anochece",
    horasLuz: "Horas de luz",
    luzIgual: "Igual que ayer.",
    luzDif: (min, menos) => `${min} min ${menos ? "menos" : "más"} que ayer.`,
    ahoraAst: (h) => `Ahora en Asturias · ${h}`,
    lluviaCero: "No se espera lluvia en esta hora en ningún concejo.",
    lluviaToda: "Lluvia probable en toda Asturias en esta hora.",
    lluviaParcial: (n, total) => `Lluvia probable (50 % o más) en ${n} de ${total} concejos.`,
    masCalido: "Más templado",
    masFrio: "Más frío",
    masLluvia: "Más lluvia",
    pieAhora: "Concejos con probabilidad de lluvia de 50 % o más, por zona.",
    rangoAsturias: "Rango en Asturias",
    graf36Tit: "Próximas 36 horas",
    graf36Aria: "Temperatura media prevista por zona en las próximas 36 horas",
    graf36Resumen: ({ minM, cuandoMin, maxC, cuandoMax }) =>
      `Mínima en la montaña de ${minM} (${cuandoMin}); en la costa se llega a ${maxC} (${cuandoMax}).`,
    graf36Cuando: (dia, hh) => `${dia} a las ${hh} h`,
    graf36Pie: "Media de los concejos de cada zona. Zona sombreada: noche.",
    asturiasResumen: (mn, mx) => `Asturias ${mn} a ${mx}`,
    predAemetTit: "Predicción de AEMET para Asturias",
    paraHoy: "Para hoy",
    paraManana: "Para mañana",
    elaboradaEl: (f) => `elaborada el ${f}`,
    fuente: "Fuente: AEMET.",
    normalTit: "Hoy frente a lo normal",
    normalAhora: "Ahora",
    normalMin: "Mínima",
    normalMax: "Máxima*",
    normalTag: "normal",
    normalPie: ({ hora, mes }) =>
      `Temperaturas medidas hoy en estaciones de AEMET (última, ${hora}). *Máxima de hoy hasta ahora. Diferencia con la media de mínimas y máximas de ${mes}, 1991–2020.`,
    montanaTit: "🏔️ Picos de Europa hoy",
    isocero: "Isoterma 0°",
    precipitacion: "Precipitación",
    verPredCompleta: "Ver predicción completa",
    cieloLbl: "Cielo",
    tempLbl: "Temperaturas",
    vientoLbl: "Viento",
    lugarCol: "Lugar",
    minCol: "Mín",
    maxCol: "Máx",
    sensCol: "Sensación",
    montanaPie: "Predicción de montaña de AEMET. Sensación: térmica mínima.",
    estaciones: { oviedo: "Oviedo", gijon: "Gijón", aeropuerto: "Aeropuerto" },
  },
};

export function t(clave, ...args) {
  const val = TEXTOS[idiomaActual][clave];
  if (typeof val === "function") return args.length ? val(...args) : val;
  return val ?? clave;
}

export function traducirFenomeno(fen) {
  if (!fen) return "";
  const m = TEXTOS[idiomaActual].fenomenos[String(fen).toLowerCase()];
  return m || fen;
}

export function traducirEstacion(clave, nombreOrig) {
  return TEXTOS[idiomaActual].estaciones[clave] || nombreOrig;
}
