import { REF_MOVIL } from "./config.js";
import { t, esc, nombreMostrado } from "./i18n.js";
import {
  ESCALA_TEMP,
  ESCALA_LLUVIA,
  COLOR_CIELO,
  calcularRango,
  colorDe,
  tempMostrada,
  lluviaMostrada,
  cieloDe,
  tipoCielo,
  claveCielo,
  horaMadridNum,
} from "./tiempo.js";

const NS = "http://www.w3.org/2000/svg";
const BASE = { x: 0, y: 0, w: 1000, h: 420 };

export function crearMapa({ svg, cajaMapa, leyendaEl, reencuadrarBtn, onSelect, getState }) {
  const caminos = new Map();
  const areas = new Map();
  let ordenPorArea = [];
  let vb = { ...BASE };
  let rafId = 0;
  let rectCache = null;

  function textoValor(c, modo) {
    if (!c) return "–";
    if (modo === "lluvia") {
      const lp = lluviaMostrada(c);
      return lp != null ? `${Math.round(lp)}%` : "–";
    }
    const tm = tempMostrada(c, modo);
    return tm != null ? `${Math.round(tm)}°` : "–";
  }

  function dibujarMapa(mapa) {
    svg.innerHTML = "";
    svg.setAttribute("viewBox", mapa.viewBox);
    const gC = document.createElementNS(NS, "g");
    for (const m of mapa.concejos) {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", m.d);
      p.setAttribute("class", "concejo");
      p.setAttribute("tabindex", "0");
      p.setAttribute("role", "button");
      p.setAttribute("aria-label", m.nombre);
      p.dataset.codigo = m.codigo;
      const title = document.createElementNS(NS, "title");
      title.textContent = m.nombre;
      p.appendChild(title);
      gC.appendChild(p);
      caminos.set(m.codigo, p);
    }
    svg.appendChild(gC);
    const gR = document.createElementNS(NS, "g");
    gR.id = "rotulos";
    svg.appendChild(gR);
    for (const m of mapa.concejos) {
      const b = caminos.get(m.codigo).getBBox();
      areas.set(m.codigo, b.width * b.height);
    }
    ordenPorArea = [...mapa.concejos].sort((a, b) => (areas.get(b.codigo) || 0) - (areas.get(a.codigo) || 0));
  }

  function pintarLeyenda(rango) {
    const { estado, modo } = getState();
    if (modo === "cielo") {
      const presentes = new Set(
        (estado ? estado.concejos : []).map((c) => claveCielo(tipoCielo(cieloDe(c)))).filter(Boolean)
      );
      const nombres = t("cieloLeyenda");
      leyendaEl.innerHTML =
        Object.entries(nombres)
          .filter(([k]) => presentes.has(k))
          .map(([k, n]) => `<span class="chip"><i style="background:${COLOR_CIELO[k]}"></i>${esc(n)}</span>`)
          .join("") || `<span>${esc(t("sinDatosCielo"))}</span>`;
      return;
    }
    if (modo === "lluvia") {
      const grad = ESCALA_LLUVIA.map(([p, c]) => `${c} ${p * 100}%`).join(", ");
      leyendaEl.innerHTML = `<span>0%</span><span class="barra" style="background:linear-gradient(90deg, ${grad})"></span><span>100%</span><span>· ${esc(t("leyendaLluvia"))}</span>`;
      return;
    }
    const grad = ESCALA_TEMP.map(([p, c]) => `${c} ${p * 100}%`).join(", ");
    const que = modo === "max" ? t("leyendaMax") : t("leyendaHora")(String(horaMadridNum()).padStart(2, "0"));
    leyendaEl.innerHTML = `<span>${rango.lo}°</span><span class="barra" style="background:linear-gradient(90deg, ${grad})"></span><span>${rango.hi}°</span><span>· ${esc(que)}</span>`;
  }

  function pintarRotulosAhora() {
    rafId = 0;
    const g = document.getElementById("rotulos");
    const { mapa, porCodigo, modo, hayFiltroActivo, coincide, nombresAst } = getState();
    if (!g || !mapa) return;
    g.innerHTML = "";

    const ancho = (rectCache ? rectCache.width : svg.getBoundingClientRect().width) || 1;
    const px = ancho / vb.w;
    const u = 1 / px;
    const ocupados = [];
    const choca = (r) => ocupados.some((o) => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0);

    const anadirEtiqueta = (m, lineas, fStroke) => {
      const caja = (ls) => {
        const w = Math.max(...ls.map(([txt, f]) => txt.length * f * 0.56)) + 4 * u;
        const h = ls.reduce((s, [, f]) => s + f * 1.15, 0);
        return { x0: m.cx - w / 2, x1: m.cx + w / 2, y0: m.cy - h / 2, y1: m.cy + h / 2 };
      };
      let ls = lineas;
      let r = caja(ls);
      if (choca(r) && ls.length > 1) {
        ls = [ls[ls.length - 1]];
        r = caja(ls);
      }
      if (choca(r)) return;
      ocupados.push(r);
      const txtEl = document.createElementNS(NS, "text");
      txtEl.setAttribute("class", "rotulo");
      txtEl.setAttribute("stroke-width", String(fStroke));
      let y = r.y0;
      for (const [txt, f, cls] of ls) {
        const s = document.createElementNS(NS, "tspan");
        s.setAttribute("x", m.cx);
        s.setAttribute("y", y + (f * 1.15) / 2);
        s.setAttribute("font-size", f);
        if (cls) s.setAttribute("class", cls);
        s.textContent = txt;
        txtEl.appendChild(s);
        y += f * 1.15;
      }
      g.appendChild(txtEl);
    };

    if (px < 0.85) {
      // Vista xeneral móvil: amosar 5 referencies bien espaciaes
      const porCodMapa = new Map(mapa.concejos.map((m) => [m.codigo, m]));
      for (const cod of REF_MOVIL) {
        const m = porCodMapa.get(cod);
        if (!m || m.cx < vb.x || m.cx > vb.x + vb.w || m.cy < vb.y || m.cy > vb.y + vb.h) continue;
        const c = porCodigo.get(cod);
        if (hayFiltroActivo && !coincide(c || { codigo: m.codigo, nombre: m.nombre })) continue;
        const val = textoValor(c, modo);
        if (val === "–") continue;
        anadirEtiqueta(m, [[val, 11.5 * u, ""]], 2.8 * u);
      }
      return;
    }

    const conNombre = px >= 1.5;
    const fT = 13 * u;
    const fN = 11 * u;
    for (const m of ordenPorArea) {
      if (m.cx < vb.x || m.cx > vb.x + vb.w || m.cy < vb.y || m.cy > vb.y + vb.h) continue;
      const c = porCodigo.get(m.codigo);
      if (hayFiltroActivo && !coincide(c || { codigo: m.codigo, nombre: m.nombre })) continue;
      const val = textoValor(c, modo);
      const nom = nombreMostrado(c || { nombre: m.nombre }, nombresAst) || m.nombre;
      const lineas = conNombre ? [[nom, fN, "nombre"], [val, fT, ""]] : [[val, fT, ""]];
      anadirEtiqueta(m, lineas, 3 * u);
    }
  }

  function programarRotulos() {
    if (rafId) return;
    rafId = requestAnimationFrame(pintarRotulosAhora);
  }

  function pintar() {
    const { mapa, estado, porCodigo, modo, activa, hayFiltroActivo, coincide, nombresAst } = getState();
    if (!mapa) return;
    const rango = calcularRango(estado ? estado.concejos : [], modo);
    for (const m of mapa.concejos) {
      const p = caminos.get(m.codigo);
      const c = porCodigo.get(m.codigo);
      p.style.fill = colorDe(c, modo, rango);
      p.classList.toggle("activo", m.codigo === activa);
      p.classList.toggle("apagado", hayFiltroActivo && !coincide(c || { codigo: m.codigo, nombre: m.nombre }));
      const nom = nombreMostrado(c || { nombre: m.nombre }, nombresAst) || m.nombre;
      const val = c ? textoValor(c, modo) : "";
      const etiqueta = val && val !== "–" ? `${nom} (${val})` : nom;
      const titleEl = p.querySelector("title");
      if (titleEl) titleEl.textContent = etiqueta;
      p.setAttribute("aria-label", etiqueta);
    }
    pintarLeyenda(rango);
    programarRotulos();
  }

  // ---------- zoom y desplazamientu ----------
  function limitar() {
    vb.w = Math.min(BASE.w, Math.max(BASE.w / 10, vb.w));
    vb.h = vb.w * (BASE.h / BASE.w);
    vb.x = Math.min(BASE.w - vb.w, Math.max(0, vb.x));
    vb.y = Math.min(BASE.h - vb.h, Math.max(0, vb.y));
  }

  function aplicarVista() {
    limitar();
    svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    reencuadrarBtn.hidden = vb.w > BASE.w * 0.98;
    programarRotulos();
  }

  function aSvg(clientX, clientY) {
    const r = rectCache || svg.getBoundingClientRect();
    return {
      x: vb.x + ((clientX - r.left) / r.width) * vb.w,
      y: vb.y + ((clientY - r.top) / r.height) * vb.h,
    };
  }

  function zoomEn(factor, clientX, clientY) {
    const p = aSvg(clientX, clientY);
    const w = vb.w / factor;
    vb.x = p.x - ((p.x - vb.x) * w) / vb.w;
    vb.y = p.y - ((p.y - vb.y) * w) / vb.w;
    vb.w = w;
    aplicarVista();
  }

  const punteros = new Map();
  let gesto = null;

  cajaMapa.addEventListener("pointerdown", (e) => {
    rectCache = svg.getBoundingClientRect();
    cajaMapa.setPointerCapture(e.pointerId);
    punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (punteros.size === 1) gesto = { x: e.clientX, y: e.clientY, movido: false };
    else if (gesto) gesto.movido = true;
  });

  cajaMapa.addEventListener("pointermove", (e) => {
    if (!punteros.has(e.pointerId)) return;
    const antes = [...punteros.values()].map((p) => ({ ...p }));
    punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ahora = [...punteros.values()];
    const r = rectCache || svg.getBoundingClientRect();
    if (ahora.length === 1) {
      const dx = ahora[0].x - antes[0].x;
      const dy = ahora[0].y - antes[0].y;
      if (gesto && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 8) gesto.movido = true;
      if (!gesto || !gesto.movido) return;
      vb.x -= (dx / r.width) * vb.w;
      vb.y -= (dy / r.height) * vb.h;
      aplicarVista();
    } else if (ahora.length === 2) {
      const d0 = Math.hypot(antes[0].x - antes[1].x, antes[0].y - antes[1].y);
      const d1 = Math.hypot(ahora[0].x - ahora[1].x, ahora[0].y - ahora[1].y);
      const mx = (ahora[0].x + ahora[1].x) / 2;
      const my = (ahora[0].y + ahora[1].y) / 2;
      const mx0 = (antes[0].x + antes[1].x) / 2;
      const my0 = (antes[0].y + antes[1].y) / 2;
      vb.x -= ((mx - mx0) / r.width) * vb.w;
      vb.y -= ((my - my0) / r.height) * vb.h;
      if (d0 > 0) zoomEn(d1 / d0, mx, my);
      else aplicarVista();
    }
  });

  function soltar(e) {
    if (!punteros.has(e.pointerId)) return;
    punteros.delete(e.pointerId);
    if (punteros.size === 0 && gesto && !gesto.movido && e.type === "pointerup") {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const p = el && el.closest && el.closest("[data-codigo]");
      if (p) onSelect(p.dataset.codigo);
    }
    if (punteros.size === 0) {
      gesto = null;
      rectCache = null;
    }
  }

  cajaMapa.addEventListener("pointerup", soltar);
  cajaMapa.addEventListener("pointercancel", soltar);
  cajaMapa.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoomEn(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY);
    },
    { passive: false }
  );
  cajaMapa.addEventListener("dblclick", (e) => zoomEn(2, e.clientX, e.clientY));
  svg.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const p = e.target && e.target.closest && e.target.closest("[data-codigo]");
    if (p) {
      e.preventDefault();
      onSelect(p.dataset.codigo);
    }
  });

  reencuadrarBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    vb = { ...BASE };
    aplicarVista();
  });
  reencuadrarBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  window.addEventListener("resize", () => {
    rectCache = null;
    programarRotulos();
  });

  return { dibujarMapa, pintar, programarRotulos };
}
