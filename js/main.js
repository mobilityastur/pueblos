import {
  VERSION_APP,
  REFRESCO_MS,
  URL_DATOS,
  URL_MAPA,
  URL_ZONAS,
  URL_CONCEJOS,
  URL_WEBCAMS,
  URL_NOMBRES_AST,
} from "./config.js";
import {
  getIdioma,
  setIdioma,
  t,
  esc,
  normalizar,
  nombreMostrado,
  nombreSecundario,
  descripcionCielo,
} from "./i18n.js";
import {
  claveHora,
  tempMostrada,
  lluviaMostrada,
  cieloDe,
  tipoCielo,
  claveCielo,
  ICONO,
  colorDe,
  calcularRango,
  fmtHoraMadrid,
} from "./tiempo.js";
import { crearMapa } from "./mapa.js";
import { crearFicha } from "./ficha.js";
import { crearPanel } from "./panel.js";

const CLAVE_MODO = "pueblos-modo";
const CLAVE_FAVS = "pueblos-favs";
const CLAVE_CACHE_DATOS = "pueblos-ultimo-estado";

const svg = document.getElementById("svg");
const cajaMapa = document.getElementById("mapa");
const leyendaEl = document.getElementById("leyenda");
const reencuadrarBtn = document.getElementById("reencuadrar");
const panelEl = document.getElementById("panel");
const lista = document.getElementById("lista");
const buscar = document.getElementById("buscar");
const borrar = document.getElementById("borrar");
const verTodosBtn = document.getElementById("ver-todos");
const filtrosEl = document.getElementById("filtros");
const catsEl = document.getElementById("cats-webcam");
const favoritosEl = document.getElementById("favoritos");
const fichaEl = document.getElementById("ficha");
const veloEl = document.getElementById("velo");
const estadoDatosEl = document.getElementById("estado-datos");

let mapa = null;
let estado = null;
let zonas = {};
let concejosBase = new Map();
let webcamsBase = new Map();
let nombresAst = {};
let porCodigo = new Map();

let modo = leerModo();
let filtroTexto = "";
let filtroTipo = "todos"; // todos | webcam | costa | interior | montana
let filtroCat = "todas";  // todas | playa | puerto | montana | poblacion | rio
let activa = null;
let listaAbierta = false;
let datosOffline = false;
let favoritos = leerFavoritos();

function leerModo() {
  try {
    const v = localStorage.getItem(CLAVE_MODO);
    return ["temp", "max", "cielo", "lluvia"].includes(v) ? v : "temp";
  } catch {
    return "temp";
  }
}

function guardarModo(m) {
  try {
    localStorage.setItem(CLAVE_MODO, m);
  } catch {
    /* ensin almacenamientu */
  }
}

function leerFavoritos() {
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_FAVS) || "[]");
    return Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function guardarFavoritos() {
  try {
    localStorage.setItem(CLAVE_FAVS, JSON.stringify(favoritos));
  } catch {
    /* ensin almacenamientu */
  }
}

function webcamsDe(c) {
  if (!c) return [];
  const base = webcamsBase.get(c.nombre);
  if (base && base.length) return base;
  return c.webcams || [];
}

function coincide(c) {
  if (!c) return false;
  if (filtroTexto) {
    const ast = (nombresAst && nombresAst[c.nombre]) || c.nombreAst || "";
    const okTxt = normalizar(c.nombre).includes(filtroTexto) || normalizar(ast).includes(filtroTexto);
    if (!okTxt) return false;
  }
  if (filtroTipo === "webcam") {
    const cams = webcamsDe(c);
    if (!cams.length) return false;
    if (filtroCat !== "todas" && !cams.some((w) => (w.categorias || []).includes(filtroCat))) return false;
  } else if (filtroTipo === "costa" || filtroTipo === "interior" || filtroTipo === "montana") {
    if ((zonas[c.nombre] || "interior") !== filtroTipo) return false;
  }
  return true;
}

function hayFiltroActivo() {
  return !!filtroTexto || filtroTipo !== "todos";
}

function textoEstado(c) {
  if (!c.tiempo) return t("sinPrevisionCorto");
  if (modo === "lluvia") {
    const lp = lluviaMostrada(c);
    const d = descripcionCielo(cieloDe(c));
    return lp != null ? `${Math.round(lp)}% · ${d}` : d;
  }
  return descripcionCielo(cieloDe(c));
}

function valorDatoLista(c) {
  if (modo === "lluvia") {
    const lp = lluviaMostrada(c);
    return lp != null ? `${Math.round(lp)}%` : "–";
  }
  const tm = tempMostrada(c, modo);
  return tm != null ? `${Math.round(tm)}°` : "–";
}

const mapaCtrl = crearMapa({
  svg,
  cajaMapa,
  leyendaEl,
  reencuadrarBtn,
  onSelect: (codigo) => fichaCtrl.abrirFicha(porCodigo.get(codigo)),
  getState: () => ({
    mapa,
    estado,
    porCodigo,
    modo,
    activa,
    hayFiltroActivo: hayFiltroActivo(),
    coincide,
    nombresAst,
  }),
});

const fichaCtrl = crearFicha({
  ficha: fichaEl,
  velo: veloEl,
  onOpen: (codigo) => {
    activa = codigo;
    mapaCtrl.pintar();
  },
  onClose: () => {
    activa = null;
    mapaCtrl.pintar();
  },
  onToggleFav: (codigo) => {
    const idx = favoritos.indexOf(codigo);
    if (idx >= 0) favoritos.splice(idx, 1);
    else favoritos.unshift(codigo);
    guardarFavoritos();
    pintarFavoritos();
    panelCtrl.pintarPanel(estado);
    if (activa === codigo) fichaCtrl.abrirFicha(porCodigo.get(codigo), { enfocar: false });
  },
  isFav: (codigo) => favoritos.includes(codigo),
  getNombresAst: () => nombresAst,
  getWebcams: webcamsDe,
});

const panelCtrl = crearPanel({
  panelEl,
  onSelectConcejo: (codigo) => fichaCtrl.abrirFicha(porCodigo.get(codigo)),
  getZonas: () => zonas,
  getNombresAst: () => nombresAst,
  getFavoritoPrincipal: () => favoritos.map((cod) => porCodigo.get(cod)).find(Boolean) || null,
});

function mostrarEstado() {
  if (!estado) {
    estadoDatosEl.textContent = t("sinDatos");
    return;
  }
  const con = estado.concejos.filter((c) => c.tiempo).length;
  const hora = fmtHoraMadrid(estado.generado);
  const pista = matchMedia("(pointer: coarse)").matches ? t("pistaPellizcar") : "";
  const offline = datosOffline ? t("offlineAviso") : "";
  estadoDatosEl.textContent = t("estadoAct")({ con, total: estado.concejos.length, hora, pista, offline });
}

function pintarFavoritos() {
  if (!estado || !favoritos.length) {
    favoritosEl.hidden = true;
    favoritosEl.innerHTML = "";
    return;
  }
  const items = favoritos.map((cod) => porCodigo.get(cod)).filter(Boolean);
  if (!items.length) {
    favoritosEl.hidden = true;
    return;
  }
  favoritosEl.hidden = false;
  favoritosEl.innerHTML = `<span class="fav-etiq">${esc(t("favoritosTitulo"))}:</span>${items
    .map((c) => {
      const tm = tempMostrada(c, "temp");
      const cl = claveCielo(tipoCielo(cieloDe(c)));
      const ic = cl ? ICONO[cl] || "" : "";
      return `<button type="button" class="fav-chip" data-codigo="${esc(c.codigo)}">
        <span>${ic} ${esc(nombreMostrado(c, nombresAst))}</span>
        <b>${tm != null ? `${Math.round(tm)}°` : "–"}</b>
      </button>`;
    })
    .join("")}`;
  favoritosEl.querySelectorAll("[data-codigo]").forEach((b) =>
    b.addEventListener("click", () => fichaCtrl.abrirFicha(porCodigo.get(b.dataset.codigo)))
  );
}

function pintarFiltros() {
  const fTxt = t("filtros");
  const conCam = estado ? estado.concejos.filter((c) => webcamsDe(c).length > 0).length : 0;
  filtrosEl.setAttribute("aria-label", t("filtrosAria"));
  filtrosEl.querySelectorAll("button").forEach((b) => {
    const f = b.dataset.filtro;
    b.setAttribute("aria-pressed", String(f === filtroTipo));
    b.textContent = f === "webcam" && conCam ? `${fTxt[f]} (${conCam})` : fTxt[f];
  });
  catsEl.hidden = filtroTipo !== "webcam";
  if (!catsEl.hidden) {
    const cTxt = t("cats");
    catsEl.setAttribute("aria-label", t("catsAria"));
    catsEl.querySelectorAll("button").forEach((b) => {
      const c = b.dataset.cat;
      b.setAttribute("aria-pressed", String(c === filtroCat));
      b.textContent = cTxt[c];
    });
  }
}

function pintarLista() {
  if (!estado) return;
  const verLista = hayFiltroActivo() || listaAbierta;
  lista.hidden = !verLista;
  panelEl.hidden = verLista;
  verTodosBtn.hidden = hayFiltroActivo();
  verTodosBtn.textContent = listaAbierta ? t("volverResumen") : t("verTodos")(estado.concejos.length);
  if (!verLista) {
    panelCtrl.pintarPanel(estado);
    return;
  }
  const rango = calcularRango(estado.concejos, modo);
  const locale = getIdioma() === "es" ? "es" : "ast";
  const filas = [...estado.concejos]
    .filter(coincide)
    .sort((a, b) => nombreMostrado(a, nombresAst).localeCompare(nombreMostrado(b, nombresAst), locale));
  lista.innerHTML =
    filas
      .map((c) => {
        const cams = webcamsDe(c).length;
        const sec = nombreSecundario(c, nombresAst);
        const camTxt = cams ? `📷 ${cams} ${cams > 1 ? t("webcamPlural") : t("webcamSingular")}` : "";
        const sub = [sec, camTxt].filter(Boolean).join(" · ");
        return `<li><button type="button" data-codigo="${esc(c.codigo)}">
          <span class="punto" style="background:${colorDe(c, modo, rango)}"></span>
          <span class="nom"><b>${esc(nombreMostrado(c, nombresAst))}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>
          <span class="dato">${valorDatoLista(c)}<small>${esc(textoEstado(c))}</small></span>
        </button></li>`;
      })
      .join("") || `<li class="sin-cam">${esc(t("ningunCoincide"))}</li>`;
}

function aplicarTextosEstaticos() {
  const lang = getIdioma();
  document.documentElement.lang = lang;
  document.title = t("tituloDoc");
  document.querySelector(".cabecera h1").innerHTML = t("tituloHtml");
  document.querySelector(".modos").setAttribute("aria-label", t("modoAria"));
  const modosTxt = t("modos");
  document.querySelectorAll(".modos button").forEach((b) => {
    b.textContent = modosTxt[b.dataset.modo];
    b.setAttribute("aria-selected", String(b.dataset.modo === modo));
  });
  cajaMapa.setAttribute("aria-label", t("mapaAria"));
  reencuadrarBtn.setAttribute("aria-label", t("reencuadrarAria"));
  buscar.placeholder = t("buscarPlaceholder");
  buscar.setAttribute("aria-label", t("buscarAria"));
  borrar.setAttribute("aria-label", t("borrarAria"));
  document.querySelector(".creditos").textContent = t("creditos");
  document.querySelectorAll(".idioma button").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  });
  pintarFiltros();
  mostrarEstado();
  pintarFavoritos();
  pintarLista();
  mapaCtrl.pintar();
  if (activa && porCodigo.has(activa)) {
    fichaCtrl.abrirFicha(porCodigo.get(activa), { enfocar: false });
  }
}

function enriquecerEstado(raw) {
  if (!raw || !Array.isArray(raw.concejos)) return raw;
  for (const c of raw.concejos) {
    const base = concejosBase.get(c.codigo);
    if (base) {
      if (c.lat == null) c.lat = base.lat;
      if (c.lon == null) c.lon = base.lon;
    }
    if (nombresAst && nombresAst[c.nombre]) {
      c.nombreAst = nombresAst[c.nombre];
    }
  }
  return raw;
}

function abrirDesdeUrl() {
  const params = new URLSearchParams(location.search);
  const q = params.get("conceyu") || location.hash.replace(/^#/, "");
  if (!q || !estado) return;
  if (porCodigo.has(q)) {
    fichaCtrl.abrirFicha(porCodigo.get(q));
    return;
  }
  const nq = normalizar(q);
  const match = estado.concejos.find(
    (c) => normalizar(c.nombre) === nq || normalizar(nombreMostrado(c, nombresAst)) === nq
  );
  if (match) fichaCtrl.abrirFicha(match);
}

async function fetchJsonOpcional(url, defecto) {
  try {
    const r = await fetch(url);
    if (!r.ok) return defecto;
    return await r.json();
  } catch {
    return defecto;
  }
}

async function cargarDatos() {
  const cubo5m = Math.floor(Date.now() / 300000);
  let data = null;
  try {
    const r = await fetch(`${URL_DATOS}?t=${cubo5m}`, { cache: "no-cache" });
    if (!r.ok) throw new Error(String(r.status));
    data = await r.json();
    datosOffline = false;
    try {
      localStorage.setItem(CLAVE_CACHE_DATOS, JSON.stringify(data));
    } catch {
      /* ensin almacenamientu */
    }
  } catch {
    if (estado) return;
    try {
      const cached = localStorage.getItem(CLAVE_CACHE_DATOS);
      if (cached) {
        datosOffline = true;
        data = JSON.parse(cached);
      }
    } catch {
      /* ensin caché llocal */
    }
    if (!data) {
      estadoDatosEl.textContent = t("errorDatos");
      return;
    }
  }

  estado = enriquecerEstado(data);
  porCodigo = new Map(estado.concejos.map((c) => [c.codigo, c]));
  mostrarEstado();
  pintarFiltros();
  pintarFavoritos();
  pintarLista();
  mapaCtrl.pintar();
  if (activa && porCodigo.has(activa)) {
    fichaCtrl.abrirFicha(porCodigo.get(activa), { enfocar: false });
  }
}

async function comprobarVersion() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
    const { version } = await r.json();
    if (version && version !== VERSION_APP) {
      const clave = `pueblos-recarga-${version}`;
      let ya = false;
      try {
        ya = sessionStorage.getItem(clave);
        sessionStorage.setItem(clave, "1");
      } catch {
        /* ensin almacenamientu */
      }
      if (!ya) location.replace(`${location.pathname}?v=${version}`);
    }
  } catch {
    /* ensin conexón */
  }
}

// Eventos
lista.addEventListener("click", (e) => {
  const b = e.target.closest("[data-codigo]");
  if (b) fichaCtrl.abrirFicha(porCodigo.get(b.dataset.codigo));
});

let timerBuscar = 0;
buscar.addEventListener("input", () => {
  borrar.hidden = !buscar.value;
  clearTimeout(timerBuscar);
  timerBuscar = setTimeout(() => {
    filtroTexto = normalizar(buscar.value.trim());
    pintarLista();
    mapaCtrl.pintar();
  }, 100);
});

borrar.addEventListener("click", () => {
  clearTimeout(timerBuscar);
  buscar.value = "";
  borrar.hidden = true;
  filtroTexto = "";
  pintarLista();
  mapaCtrl.pintar();
  buscar.blur();
});

document.querySelectorAll(".modos button").forEach((b) => {
  b.setAttribute("aria-selected", String(b.dataset.modo === modo));
  b.addEventListener("click", () => {
    modo = b.dataset.modo;
    guardarModo(modo);
    document.querySelectorAll(".modos button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    mapaCtrl.pintar();
    pintarLista();
  });
});

filtrosEl.addEventListener("click", (e) => {
  const b = e.target.closest("[data-filtro]");
  if (!b) return;
  const f = b.dataset.filtro;
  filtroTipo = filtroTipo === f && f !== "todos" ? "todos" : f;
  if (filtroTipo !== "webcam") filtroCat = "todas";
  pintarFiltros();
  pintarLista();
  mapaCtrl.pintar();
});

catsEl.addEventListener("click", (e) => {
  const b = e.target.closest("[data-cat]");
  if (!b) return;
  filtroCat = b.dataset.cat;
  pintarFiltros();
  pintarLista();
  mapaCtrl.pintar();
});

document.querySelectorAll(".idioma button").forEach((b) => {
  b.addEventListener("click", () => {
    setIdioma(b.dataset.lang);
    aplicarTextosEstaticos();
  });
});

verTodosBtn.addEventListener("click", () => {
  listaAbierta = !listaAbierta;
  pintarLista();
  if (!listaAbierta) document.querySelector(".listado").scrollIntoView({ behavior: "smooth" });
});

let horaPintada = claveHora();
setInterval(() => {
  if (claveHora() === horaPintada || !estado) return;
  horaPintada = claveHora();
  pintarFavoritos();
  pintarLista();
  mapaCtrl.pintar();
  if (activa && porCodigo.has(activa)) {
    fichaCtrl.abrirFicha(porCodigo.get(activa), { enfocar: false });
  }
}, 60000);

async function iniciar() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  comprobarVersion();
  setInterval(comprobarVersion, REFRESCO_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) comprobarVersion();
  });

  aplicarTextosEstaticos();

  const pEstaticos = Promise.all([
    fetchJsonOpcional(URL_ZONAS, {}),
    fetchJsonOpcional(URL_CONCEJOS, []),
    fetchJsonOpcional(URL_WEBCAMS, {}),
    fetchJsonOpcional(URL_NOMBRES_AST, {}),
    fetchJsonOpcional(URL_MAPA, null),
  ]).then(([z, cList, wMap, nAst, m]) => {
    zonas = z || {};
    concejosBase = new Map((cList || []).map((c) => [c.codigo, c]));
    webcamsBase = new Map(Object.entries(wMap || {}));
    nombresAst = nAst || {};
    if (m) {
      mapa = m;
      mapaCtrl.dibujarMapa(mapa);
      if (estado) {
        enriquecerEstado(estado);
        if (activa && porCodigo.has(activa)) {
          fichaCtrl.abrirFicha(porCodigo.get(activa), { enfocar: false });
        }
      }
      pintarFiltros();
      pintarFavoritos();
      pintarLista();
      mapaCtrl.pintar();
    } else {
      estadoDatosEl.textContent = t("sinMapa");
    }
  });

  await Promise.all([pEstaticos, cargarDatos()]);
  abrirDesdeUrl();
  setInterval(cargarDatos, REFRESCO_MS);
}

iniciar();
