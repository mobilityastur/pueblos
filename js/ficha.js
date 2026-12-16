import { t, esc, nombreMostrado, nombreSecundario, descripcionCielo } from "./i18n.js";
import {
  hoy,
  horas,
  horaActual,
  cieloDe,
  tipoCielo,
  claveCielo,
  fondoPostal,
  ICONO,
  claveHora,
  nombreDia,
  diaSemana,
  nivelLluvia,
  etiquetaLluvia,
  hoyISO,
  solDe,
  fmtHoraMadrid,
  fmtFechaHoraMadrid,
} from "./tiempo.js";
import { escena } from "./escena.js";

export function crearFicha({ ficha, velo, onOpen, onClose, onToggleFav, isFav, getNombresAst, getWebcams }) {
  let focoPrevio = null;

  function sincronizarUrl(codigo) {
    try {
      const url = new URL(location.href);
      if (codigo) url.searchParams.set("conceyu", codigo);
      else url.searchParams.delete("conceyu");
      history.replaceState(null, "", url.toString());
    } catch {
      /* URL non modificable */
    }
  }

  function elementosEnfocables() {
    return [...ficha.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
      (el) => !el.hidden && el.offsetParent !== null
    );
  }

  function abrirFicha(c, { enfocar = true } = {}) {
    if (!c) return;
    if (ficha.hidden) {
      focoPrevio = document.activeElement;
    }
    onOpen(c.codigo);
    sincronizarUrl(c.codigo);

    const nombresAst = getNombresAst();
    const nom = nombreMostrado(c, nombresAst);
    const sec = nombreSecundario(c, nombresAst);
    const fav = isFav(c.codigo);
    const d = hoy(c);
    const ahora = cieloDe(c);
    const hAhora = horaActual(c);
    const tAhora = hAhora && hAhora.t != null ? hAhora.t : d && d.max != null ? d.max : null;
    const tipo = c.tiempo ? fondoPostal(tipoCielo(ahora)) : "verde";
    const clave = claveHora();
    const proximas = horas(c)
      .filter((x) => x.h >= (hAhora ? hAhora.h : clave))
      .slice(0, 24);

    const franja = proximas.length
      ? `<h3>${esc(t("proximasHoras"))}</h3>
         <div class="franja-wrap">
           <div class="franja">${proximas
             .map(
               (x, i) => `
               <div class="hora${x.h.endsWith("T00") && i ? " medianoche" : ""}" data-i="${i}" role="button" tabindex="0">
                 <b>${i === 0 ? esc(t("ahora")) : `${x.h.slice(11)} h`}</b>
                 <span class="ico">${ICONO[claveCielo(tipoCielo(x))] || "·"}</span>
                 <span class="t">${x.t != null ? Math.round(x.t) + "°" : "–"}</span>
                 <span class="p">${etiquetaLluvia(x.p)}</span>
               </div>`
             )
             .join("")}</div>
         </div>
         <div class="detalle" id="detalle-horas" hidden></div>`
      : "";

    const dias = (c.tiempo && c.tiempo.dias) || [];
    const semana = dias.length
      ? `<div class="semana">${dias
          .map(
            (x, i) => `
            <div class="dia" data-i="${i}" role="button" tabindex="0">
              <b>${esc(diaSemana(x.fecha))}</b>
              <span class="max">${x.max != null ? Math.round(x.max) + "°" : "–"}</span>
              <span class="min">${x.min != null ? Math.round(x.min) + "°" : "–"}</span>
              ${etiquetaLluvia(x.lluvia)}
            </div>`
          )
          .join("")}</div><div class="detalle" id="detalle-dias" hidden></div>`
      : `<p class="sin-cam">${esc(t("sinPrevision"))}</p>`;

    let luzHtml = "";
    if (c.lat != null && c.lon != null) {
      const s = solDe(hoyISO(), c.lat, c.lon);
      const mins = (s.pone - s.sale) / 60000;
      luzHtml = `<div class="sol-ficha">
        <span>🌅 ${esc(t("amanece"))} <b>${fmtHoraMadrid(s.sale)}</b></span>
        <span>🌇 ${esc(t("anochece"))} <b>${fmtHoraMadrid(s.pone)}</b></span>
        <span>☀️ ${Math.floor(mins / 60)} h ${String(Math.round(mins % 60)).padStart(2, "0")}</span>
      </div>`;
    }

    const webcams = getWebcams(c);
    const fuentes = [...new Set(webcams.map((w) => w.fuente))].join(" y ");
    const catSing = t("catSingular");
    const camaras = webcams.length
      ? `<h3>${esc(t("webcamsTitulo"))}</h3>
         <p class="nota">${esc(t("webcamsNota")(fuentes))}</p>
         ${webcams
           .map((w) => {
             const cats = (w.categorias || [])
               .map((cat) => `<span class="cam-cat">${esc(catSing[cat] || cat)}</span>`)
               .join("");
             return `<a class="cam" href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">
               <span class="cam-info"><strong>${esc(w.nombre)}</strong>${cats ? `<span class="cam-cats">${cats}</span>` : ""}</span>
               <span class="cam-flecha" aria-hidden="true">↗</span>
             </a>`;
           })
           .join("")}`
      : `<h3>${esc(t("webcamsTitulo"))}</h3><p class="sin-cam">${esc(t("webcamsVacio"))}</p>`;

    const elab =
      c.tiempo && c.tiempo.elaborado ? `${esc(t("previsionElab")(fmtFechaHoraMadrid(c.tiempo.elaborado)))} ` : "";
    const cieloHoyTxt = c.tiempo ? descripcionCielo(ahora) : t("sinPrevisionAhora");
    const favLabel = fav ? t("favQuitar") : t("favAnadir");

    ficha.innerHTML = `
      <div class="portada ${esc(tipo)}">
        ${c.tiempo ? escena(tipoCielo(ahora)) : ""}
        <div class="portada-top">
          <span class="sello">ASTURIES</span>
          <div class="acciones-portada">
            <button type="button" class="fav" aria-pressed="${fav}" aria-label="${esc(favLabel)}" title="${esc(favLabel)}">${fav ? "★" : "☆"}</button>
            <button type="button" class="cerrar" aria-label="${esc(t("cerrar"))}">×</button>
          </div>
        </div>
        <h2 id="ficha-titulo">${esc(nom)}</h2>
        ${sec ? `<p class="concejo-es">${esc(sec)}</p>` : ""}
        <div class="hoy">
          <span class="grados">${tAhora != null ? Math.round(tAhora) + "°" : "–"}</span>
          <span class="cielo">${esc(cieloHoyTxt)}${
            d && d.max != null
              ? `<small>Máx ${Math.round(d.max)}° · Mín ${d.min != null ? Math.round(d.min) + "°" : "–"}</small>`
              : ""
          }</span>
        </div>
      </div>
      <div class="cuerpo">
        ${franja}
        <h3>${esc(t("proximosDias"))}</h3>
        ${semana}
        ${luzHtml}
        ${camaras}
        <p class="pie">${elab}${esc(t("fuenteAemet"))}</p>
      </div>`;

    ficha.hidden = false;
    velo.hidden = false;
    ficha.scrollTop = 0;

    const btnCerrar = ficha.querySelector(".cerrar");
    btnCerrar.addEventListener("click", cerrarFicha);
    ficha.querySelector(".fav").addEventListener("click", () => {
      onToggleFav(c.codigo);
    });
    if (enfocar) btnCerrar.focus();

    const detalleHora = (x) => {
      const cl = { c: x.c, d: x.d };
      const mm =
        x.mm != null && x.mm > 0
          ? `<p>${esc(t("precipitacionPrev"))}: <strong>${String(x.mm).replace(".", ",")} mm</strong></p>`
          : "";
      return `<b>${esc(nombreDia(x.h.slice(0, 10)))} ${esc(t("aLas"))} ${x.h.slice(11)}${t("enPunto")}</b>
        <p class="grande">${ICONO[claveCielo(tipoCielo(cl))] || ""} ${esc(descripcionCielo(cl))} · <strong>${
        x.t != null ? Math.round(x.t) + "°" : "–"
      }</strong></p>
        <p class="lluvia-det ${nivelLluvia(x.p)}">💧 ${esc(t("probLluvia"))}: <strong>${
        x.p != null ? Math.round(x.p) + "%" : esc(t("sinDato"))
      }</strong></p>${mm}`;
    };

    const detalleDia = (x) => {
      const cl =
        x.cielo || x.codigoCielo
          ? { c: x.codigoCielo, d: x.cielo }
          : Object.values(x.cielos || {}).find((y) => y.c || y.d) || null;
      const clDia = cl ? { c: String(cl.c || "").replace("n", ""), d: cl.d } : null;
      const desc = clDia ? descripcionCielo(clDia) : "";
      return `<b>${esc(nombreDia(x.fecha))}</b>
        <p class="grande">${clDia ? `${ICONO[claveCielo(tipoCielo(clDia))] || ""} ${esc(desc)} · ` : ""}<strong>${
        x.max != null ? Math.round(x.max) + "°" : "–"
      }</strong> / ${x.min != null ? Math.round(x.min) + "°" : "–"}</p>
        <p class="lluvia-det ${nivelLluvia(x.lluvia)}">💧 ${esc(t("probLluvia"))}: <strong>${
        x.lluvia != null ? Math.round(x.lluvia) + "%" : esc(t("sinDato"))
      }</strong></p>`;
    };

    const enlazar = (selector, caja, items, pintarDet) => {
      const det = ficha.querySelector(caja);
      if (!det) return;
      ficha.querySelectorAll(selector).forEach((el) => {
        const abrir = () => {
          const ya = el.classList.contains("sel");
          ficha.querySelectorAll(selector).forEach((o) => o.classList.remove("sel"));
          if (ya) {
            det.hidden = true;
            return;
          }
          el.classList.add("sel");
          det.innerHTML = pintarDet(items[Number(el.dataset.i)]);
          det.hidden = false;
        };
        el.addEventListener("click", abrir);
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            abrir();
          }
        });
      });
    };

    enlazar(".hora", "#detalle-horas", proximas, detalleHora);
    enlazar(".dia", "#detalle-dias", dias, detalleDia);
  }

  function cerrarFicha() {
    ficha.hidden = true;
    velo.hidden = true;
    sincronizarUrl(null);
    onClose();
    if (focoPrevio && typeof focoPrevio.focus === "function") {
      try {
        focoPrevio.focus();
      } catch {
        /* elementu yá nun ta nel DOM */
      }
    }
    focoPrevio = null;
  }

  velo.addEventListener("click", cerrarFicha);
  document.addEventListener("keydown", (e) => {
    if (ficha.hidden) return;
    if (e.key === "Escape") {
      cerrarFicha();
      return;
    }
    if (e.key === "Tab") {
      const focos = elementosEnfocables();
      if (!focos.length) return;
      const primero = focos[0];
      const ultimo = focos[focos.length - 1];
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    }
  });

  return { abrirFicha, cerrarFicha };
}
