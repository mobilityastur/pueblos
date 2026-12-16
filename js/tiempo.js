import { TZ } from "./config.js";
import { t, descripcionCielo } from "./i18n.js";

const FMT_MADRID = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export function partesMadrid(d = new Date()) {
  const fecha = d instanceof Date ? d : new Date(d);
  const map = {};
  for (const p of FMT_MADRID.formatToParts(fecha)) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const H = map.hour === "24" ? "00" : map.hour;
  return { y: map.year, m: map.month, d: map.day, H, M: map.minute };
}

export function hoyISO(d = new Date()) {
  const p = partesMadrid(d);
  return `${p.y}-${p.m}-${p.d}`;
}

export function sumarDiasISO(iso, delta) {
  const [y, m, d] = iso.split("-").map(Number);
  const u = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
  return `${u.getUTCFullYear()}-${String(u.getUTCMonth() + 1).padStart(2, "0")}-${String(u.getUTCDate()).padStart(2, "0")}`;
}

export function claveHora(d = new Date()) {
  const p = partesMadrid(d);
  return `${p.y}-${p.m}-${p.d}T${p.H}`;
}

export function horaMadridNum(d = new Date()) {
  return parseInt(partesMadrid(d).H, 10);
}

export function fmtHoraMadrid(dateOrIso) {
  if (!dateOrIso) return "";
  const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
  if (Number.isNaN(d.getTime())) return "";
  const p = partesMadrid(d);
  return `${p.H}:${p.M}`;
}

export function fmtFechaHoraMadrid(iso) {
  if (!iso) return "";
  // Si vien ensin zona horaria (como ellaboráu d'AEMET: YYYY-MM-DDTHH:MM:SS), ye hora llocal d'Asturies
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  const mesesCorto = t("mesesCorto");
  if (m && !/[Z+-]\d{2}:?\d{2}$/.test(iso) && !iso.endsWith("Z")) {
    return `${parseInt(m[3], 10)} ${mesesCorto[parseInt(m[2], 10) - 1]}, ${m[4]}:${m[5]}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = partesMadrid(d);
  return `${parseInt(p.d, 10)} ${mesesCorto[parseInt(p.m, 10) - 1]}, ${p.H}:${p.M}`;
}

export function diaSemanaIdx(fecha) {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
}

export function nombreDia(fecha) {
  const hoyS = hoyISO();
  const manS = sumarDiasISO(hoyS, 1);
  if (fecha === hoyS) return t("hoy");
  if (fecha === manS) return t("manana");
  const idx = diaSemanaIdx(fecha);
  const diaNum = parseInt(fecha.slice(8, 10), 10);
  return `${t("diasLargo")[idx]} ${diaNum}`;
}

export function diaSemana(fecha) {
  return t("diasCorto")[diaSemanaIdx(fecha)];
}

export function hoy(c) {
  return c && c.tiempo && c.tiempo.dias && c.tiempo.dias[0] ? c.tiempo.dias[0] : null;
}

export function horas(c) {
  return (c && c.tiempo && c.tiempo.horas) || [];
}

function msClaveHora(ch) {
  const [f, hh] = ch.split("T");
  const [y, m, d] = f.split("-").map(Number);
  return Date.UTC(y, m - 1, d, Number(hh));
}

// La hora en cursu (Europe/Madrid), o l'anterior si falta la exacta (como muncho 3 hores atrás).
export function horaActual(c) {
  const ahora = claveHora();
  const hs = horas(c).filter((x) => x.h <= ahora);
  const ult = hs[hs.length - 1];
  if (!ult) return null;
  const dif = (msClaveHora(ahora) - msClaveHora(ult.h)) / 3600000;
  return dif <= 3 ? ult : null;
}

export function tempMostrada(c, modo = "temp") {
  const d = hoy(c);
  if (modo === "max") return d && d.max != null ? d.max : null;
  const h = horaActual(c);
  if (h && h.t != null) return h.t;
  return d && d.max != null ? d.max : null;
}

export function lluviaMostrada(c) {
  const h = horaActual(c);
  if (h && h.p != null) return h.p;
  const d = hoy(c);
  return d && d.lluvia != null ? d.lluvia : null;
}

export function cieloActual(d) {
  if (!d) return null;
  const tramos = d.cielos || {};
  const h = horaMadridNum();
  const largo = (p) => {
    const [a, b] = p.split("-").map(Number);
    return b - a;
  };
  if (d.fecha === hoyISO()) {
    const dentro = Object.keys(tramos)
      .filter((p) => {
        const [a, b] = p.split("-").map(Number);
        return p && h >= a && h < b;
      })
      .sort((x, y) => largo(x) - largo(y));
    for (const p of dentro) if (tramos[p].c || tramos[p].d) return tramos[p];
  }
  if (d.cielo || d.codigoCielo) return { c: d.codigoCielo, d: d.cielo };
  const otro = Object.values(tramos).find((x) => x.c || x.d);
  return otro || null;
}

export function cieloDe(c) {
  const h = horaActual(c);
  if (h && (h.c || h.d)) return { c: h.c, d: h.d || descripcionCielo(h) };
  return cieloActual(hoy(c));
}

export const ICONO = {
  despejado: "☀️",
  "despejado-noche": "🌙",
  claros: "🌤️",
  "claros-noche": "☁️",
  nubes: "☁️",
  lluvia: "🌧️",
  tormenta: "⛈️",
  nieve: "🌨️",
  niebla: "🌫️",
};

export function tipoCielo(cielo) {
  if (!cielo) return { tipo: null, noche: false };
  const cod = String(cielo.c || "");
  const noche = cod.endsWith("n");
  const n = parseInt(cod, 10);
  let tipo = null;
  if (n === 11) tipo = "despejado";
  else if (n === 12 || n === 13 || n === 17) tipo = "claros";
  else if (n >= 14 && n <= 16) tipo = "nubes";
  else if ((n >= 23 && n <= 26) || (n >= 43 && n <= 46)) tipo = "lluvia";
  else if ((n >= 33 && n <= 36) || (n >= 71 && n <= 74)) tipo = "nieve";
  else if ((n >= 51 && n <= 54) || (n >= 61 && n <= 64)) tipo = "tormenta";
  else if (n >= 81 && n <= 83) tipo = "niebla";
  if (!tipo) {
    const t = String(cielo.d || "").toLowerCase();
    if (/tormenta/.test(t)) tipo = "tormenta";
    else if (/nieve|ñeve|aguanieve/.test(t)) tipo = "nieve";
    else if (/niebla|borrina|bruma|calima/.test(t)) tipo = "niebla";
    else if (/lluvia|llovi|chubasco|granizo|llovizna|orbayu/.test(t)) tipo = "lluvia";
    else if (/poco nuboso|poco ñuboso|intervalos|nubes altas|ñubes altes/.test(t)) tipo = "claros";
    else if (/cubierto|cubiertu|nuboso|ñuboso/.test(t)) tipo = "nubes";
    else if (/despejado|despexáu/.test(t)) tipo = "despejado";
  }
  return { tipo, noche };
}

export function claveCielo({ tipo, noche }) {
  if (!tipo) return null;
  return (tipo === "despejado" || tipo === "claros") && noche ? `${tipo}-noche` : tipo;
}

export function fondoPostal({ tipo, noche }) {
  if (!tipo) return "verde";
  if (tipo === "despejado" || tipo === "claros") return noche ? "noche" : "sol";
  if (tipo === "nubes") return noche ? "nube-noche" : "nube";
  return tipo;
}

export function nivelLluvia(p) {
  return p == null ? "" : p < 10 ? "nula" : p < 40 ? "baja" : p < 70 ? "media" : "alta";
}

export function etiquetaLluvia(p) {
  return p == null ? "" : `<span class="prob ${nivelLluvia(p)}">💧 ${Math.round(p)}%</span>`;
}

// ---------- colores ----------
export const ESCALA_TEMP = [
  [0, "#5B8FD6"],
  [0.25, "#4FB3C2"],
  [0.45, "#69B98A"],
  [0.65, "#C7C15A"],
  [0.82, "#F2A33D"],
  [1, "#E2583E"],
];
export const ESCALA_LLUVIA = [
  [0, "#2B4254"],
  [0.25, "#2F668A"],
  [0.55, "#2589BD"],
  [0.8, "#1668B8"],
  [1, "#5B4BC4"],
];
export const COLOR_CIELO = {
  despejado: "#F2B33D",
  "despejado-noche": "#8E86E0",
  claros: "#B9C27A",
  "claros-noche": "#5F6E9E",
  nubes: "#7E929F",
  niebla: "#B4C0C8",
  lluvia: "#3C7FB0",
  tormenta: "#B0478A",
  nieve: "#F4F8FB",
};
export const SIN_DATO = "#33475A";

export function mezclar(a, b, t) {
  const pa = a.match(/\w\w/g).map((h) => parseInt(h, 16));
  const pb = b.match(/\w\w/g).map((h) => parseInt(h, 16));
  return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

function interpolarEscala(escala, t) {
  if (t <= escala[0][0]) return escala[0][1];
  for (let i = 1; i < escala.length; i++) {
    const [t1, c1] = escala[i];
    const [t0, c0] = escala[i - 1];
    if (t <= t1) return mezclar(c0, c1, (t - t0) / (t1 - t0));
  }
  return escala[escala.length - 1][1];
}

export function calcularRango(concejos, modo) {
  const ts = (concejos || []).map((c) => tempMostrada(c, modo)).filter((x) => x != null);
  if (!ts.length) return { lo: 0, hi: 28 };
  let lo = Math.floor(Math.min(...ts));
  let hi = Math.ceil(Math.max(...ts));
  if (hi - lo < 6) {
    const m = (hi + lo) / 2;
    lo = Math.floor(m - 3);
    hi = Math.ceil(m + 3);
  }
  return { lo, hi };
}

export function colorTemp(temp, rango) {
  if (temp == null) return SIN_DATO;
  return interpolarEscala(ESCALA_TEMP, (temp - rango.lo) / (rango.hi - rango.lo || 1));
}

export function colorTempFijo(v, lo, hi) {
  return interpolarEscala(ESCALA_TEMP, (v - lo) / (hi - lo || 1));
}

export function colorLluvia(prob) {
  if (prob == null) return SIN_DATO;
  return interpolarEscala(ESCALA_LLUVIA, Math.max(0, Math.min(1, prob / 100)));
}

export function colorDe(c, modo, rango) {
  if (!c || !c.tiempo) return SIN_DATO;
  if (modo === "cielo") return COLOR_CIELO[claveCielo(tipoCielo(cieloDe(c)))] || SIN_DATO;
  if (modo === "lluvia") return colorLluvia(lluviaMostrada(c));
  return colorTemp(tempMostrada(c, modo), rango);
}

// Cálculu astronómicu de salida y puesta de sol (devuelve Dates UTC)
export function solDe(fecha, lat = 43.3893, lon = -6.0699) {
  const rad = Math.PI / 180;
  const [y, m, d] = fecha.split("-").map(Number);
  const jd = Date.UTC(y, m - 1, d, 12) / 86400000 + 2440587.5;
  const n = Math.ceil(jd - 2451545 + 0.0008);
  const js = n - lon / 360;
  const M = (357.5291 + 0.98560028 * js) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const lam = (M + C + 180 + 102.9372) % 360;
  const jt = 2451545 + js + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * lam * rad);
  const dec = Math.asin(Math.sin(lam * rad) * Math.sin(23.44 * rad));
  const w = Math.acos((Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec))) / rad;
  const aFecha = (j) => new Date((j - 2440587.5) * 86400000);
  return { sale: aFecha(jt - w / 360), pone: aFecha(jt + w / 360) };
}
