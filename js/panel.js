import { t, esc, nombreMostrado, traducirFenomeno, traducirEstacion } from "./i18n.js";
import {
  ICONO,
  claveHora,
  horaActual,
  horas,
  tipoCielo,
  claveCielo,
  etiquetaLluvia,
  colorTempFijo,
  nombreDia,
  hoyISO,
  sumarDiasISO,
  solDe,
  partesMadrid,
  fmtHoraMadrid,
  fmtFechaHoraMadrid,
} from "./tiempo.js";

const ZONA_COLOR = { costa: "#2F96C2", interior: "#5E9E3E", montana: "#A06FD3" };
const ORDEN_Z = ["costa", "interior", "montana"];
const NIVEL_ORDEN = { rojo: { c: "#E5484D", o: 0 }, naranja: { c: "#F08A24", o: 1 }, amarillo: { c: "#F2C230", o: 2 } };
const ICONO_FEN = {
  costeros: "🌊",
  nevadas: "❄️",
  lluvias: "🌧️",
  tormentas: "⛈️",
  vientos: "💨",
  nieblas: "🌫️",
  galernas: "🌬️",
  "temperaturas máximas": "🌡️",
  "temperaturas mínimas": "🥶",
  aludes: "🏔️",
};

const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const fmt = (x) => (x == null ? "–" : `${Math.round(x)}°`);

export function crearPanel({ panelEl, onSelectConcejo, getZonas, getNombresAst, getFavoritoPrincipal }) {
  let textoElegido = "hoy";
  let avisosAbiertos = false;
  let serie36 = null;

  const zonaDe = (c) => {
    const z = getZonas();
    return z[c.nombre] || "interior";
  };

  function horaAviso(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const p = partesMadrid(d);
    const f = `${p.y}-${p.m}-${p.d}`;
    return `${nombreDia(f).toLowerCase()} ${p.H}:${p.M}`;
  }

  function tarjetaAvisos(R) {
    const av = R.avisos || [];
    if (!av.length) return "";
    const grupos = new Map();
    for (const a of av) {
      const k = `${a.nivel}|${a.fenomeno}|${a.desde}|${a.hasta}`;
      if (!grupos.has(k)) grupos.set(k, { ...a, zonas: [] });
      grupos.get(k).zonas.push(a.zona);
    }
    const lista = [...grupos.values()];
    const peor = lista.reduce((a, b) => (NIVEL_ORDEN[b.nivel].o < NIVEL_ORDEN[a.nivel].o ? b : a)).nivel;
    const ahoraMs = Date.now();
    const vis = avisosAbiertos ? lista : lista.slice(0, 3);
    const nivelesTxt = t("niveles");
    return `<section class="tarjeta avisos" style="--nivel:${NIVEL_ORDEN[peor].c}">
      <h3>${esc(t("avisosTitulo")(lista.length))}</h3>
      ${vis
        .map((a) => {
          const activo = Date.parse(a.desde) <= ahoraMs;
          const ic = ICONO_FEN[String(a.fenomeno || "").toLowerCase()] || "⚠️";
          return `<div class="aviso">
            <div class="cab">
              <span class="nivel" style="background:${NIVEL_ORDEN[a.nivel].c}">${esc(nivelesTxt[a.nivel] || a.nivel)}</span>
              <b>${ic} ${esc(traducirFenomeno(a.fenomeno))}</b>
              ${activo ? `<span class="activo">${esc(t("avisoActivo"))}</span>` : ""}
            </div>
            <p class="cuando">${esc(horaAviso(a.desde))} → ${esc(horaAviso(a.hasta))}</p>
            <p class="zonas">${a.zonas.map(esc).join(" · ")}</p>
            <p class="texto">${esc(a.texto)}</p>
          </div>`;
        })
        .join("")}
      ${
        lista.length > 3
          ? `<button type="button" class="ver-avisos">${esc(
              avisosAbiertos ? t("verMenos") : t("verAvisos")(lista.length)
            )}</button>`
          : ""
      }
      <p class="pie-t">${esc(t("fuenteMeteoalerta"))}</p>
    </section>`;
  }

  function tarjetaDias(estado) {
    const fechas = [...new Set(estado.concejos.flatMap((c) => ((c.tiempo && c.tiempo.dias) || []).map((d) => d.fecha)))]
      .sort()
      .slice(0, 5);
    const filas = fechas
      .map((fe) => {
        const ds = estado.concejos
          .map((c) => ((c.tiempo && c.tiempo.dias) || []).find((d) => d.fecha === fe))
          .filter(Boolean);
        const cuenta = {};
        ds.forEach((d) => {
          const cl =
            d.cielo || d.codigoCielo
              ? { c: String(d.codigoCielo || "").replace("n", ""), d: d.cielo }
              : Object.values(d.cielos || {}).find((y) => y.c || y.d);
          const k = claveCielo(tipoCielo(cl ? { c: String(cl.c || "").replace("n", ""), d: cl.d } : null));
          if (k) cuenta[k] = (cuenta[k] || 0) + 1;
        });
        const tipo = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0];
        return {
          fe,
          mn: media(ds.map((d) => d.min).filter((x) => x != null)),
          mx: media(ds.map((d) => d.max).filter((x) => x != null)),
          ll: media(ds.map((d) => d.lluvia).filter((x) => x != null)),
          ico: tipo ? ICONO[tipo[0]] : "",
        };
      })
      .filter((x) => x.mn != null && x.mx != null);

    if (!filas.length) return "";
    const lo = Math.min(...filas.map((x) => x.mn));
    const hi = Math.max(...filas.map((x) => x.mx));
    const pos = (v) => ((v - lo) / (hi - lo || 1)) * 100;
    return `<section class="tarjeta">
      <h3>${esc(t("proximosDiasAst"))}</h3>
      <div class="dias5">${filas
        .map(
          (x) => `
          <div class="d5" title="${esc(
            t("rangoMediaTitle")({
              mn: fmt(x.mn),
              mx: fmt(x.mx),
              ll: x.ll != null ? `${Math.round(x.ll)} %` : "–",
            })
          )}">
            <span class="nom">${esc(nombreDia(x.fe).replace(/ \d+$/, ""))}</span>
            <span class="ico">${x.ico}</span>
            <span class="mn">${fmt(x.mn)}</span>
            <span class="rango"><i style="left:${pos(x.mn)}%;width:${Math.max(
            pos(x.mx) - pos(x.mn),
            3
          )}%;background:linear-gradient(90deg, ${colorTempFijo(x.mn, lo, hi)}, ${colorTempFijo(x.mx, lo, hi)})"></i></span>
            <span class="mx">${fmt(x.mx)}</span>${etiquetaLluvia(x.ll)}
          </div>`
        )
        .join("")}</div>
      <p class="pie-t">${esc(t("pieDiasAst"))}</p>
    </section>`;
  }

  function tarjetaSol() {
    const hoyS = hoyISO();
    const ayerS = sumarDiasISO(hoyS, -1);
    const fav = getFavoritoPrincipal();
    const nombresAst = getNombresAst();
    const lugar = fav ? nombreMostrado(fav, nombresAst) : "Grau";
    const lat = fav && fav.lat != null ? fav.lat : 43.3893;
    const lon = fav && fav.lon != null ? fav.lon : -6.0699;
    const s = solDe(hoyS, lat, lon);
    const sa = solDe(ayerS, lat, lon);
    const luz = (s.pone - s.sale) / 60000;
    const dif = Math.round(luz - (sa.pone - sa.sale) / 60000);
    return `<section class="tarjeta">
      <h3>${esc(t("luzTitulo")(lugar))}</h3>
      <div class="sol">
        <div><small>${esc(t("amanece"))}</small><strong>${fmtHoraMadrid(s.sale)}</strong></div>
        <div><small>${esc(t("anochece"))}</small><strong>${fmtHoraMadrid(s.pone)}</strong></div>
        <div><small>${esc(t("horasLuz"))}</small><strong>${Math.floor(luz / 60)} h ${String(Math.round(luz % 60)).padStart(2, "0")}</strong></div>
      </div>
      <p class="pie-t">${esc(dif === 0 ? t("luzIgual") : t("luzDif")(Math.abs(dif), dif < 0))}</p>
    </section>`;
  }

  function tarjetaAhora(estado) {
    const filas = estado.concejos.map((c) => ({ c, h: horaActual(c) })).filter((x) => x.h && x.h.t != null);
    if (!filas.length) return "";
    const nombresAst = getNombresAst();
    const calido = filas.reduce((a, b) => (b.h.t > a.h.t ? b : a));
    const frio = filas.reduce((a, b) => (b.h.t < a.h.t ? b : a));
    const lluvioso = filas.reduce((a, b) =>
      (b.h.p ?? -1) > (a.h.p ?? -1) || ((b.h.p ?? -1) === (a.h.p ?? -1) && (b.h.mm ?? 0) > (a.h.mm ?? 0)) ? b : a
    );
    const hora = `${partesMadrid().H}:00`;
    const porZona = ORDEN_Z.map((z) => {
      const fz = filas.filter((x) => zonaDe(x.c) === z);
      const n = fz.filter((x) => (x.h.p ?? 0) >= 50).length;
      return { z, n, total: fz.length };
    });
    const totalLl = porZona.reduce((a, b) => a + b.n, 0);
    const resumen =
      totalLl === 0
        ? t("lluviaCero")
        : totalLl === filas.length
          ? t("lluviaToda")
          : t("lluviaParcial")(totalLl, filas.length);
    const zonasTxt = t("zonas");
    const ext = (txt, x, valor) =>
      `<button type="button" class="extremo" data-codigo="${esc(x.c.codigo)}"><small>${esc(txt)}</small><strong>${valor}</strong><span>${esc(
        nombreMostrado(x.c, nombresAst)
      )}</span></button>`;

    return `<section class="tarjeta">
      <h3>${esc(t("ahoraAst")(hora))}</h3>
      <p class="resumen">${esc(resumen)}</p>
      <div class="extremos">
        ${ext(t("masCalido"), calido, fmt(calido.h.t))}
        ${ext(t("masFrio"), frio, fmt(frio.h.t))}
        ${ext(t("masLluvia"), lluvioso, lluvioso.h.p != null ? `${Math.round(lluvioso.h.p)}%` : "–")}
      </div>
      <div class="zonas-lluvia">${porZona
        .map(
          ({ z, n, total }) => `
          <div class="zl">
            <b><span class="punto-z" style="background:${ZONA_COLOR[z]}"></span>${esc(zonasTxt[z])}</b>
            <div class="pista"><div class="lleno" style="width:${total ? (n / total) * 100 : 0}%;background:${ZONA_COLOR[z]}"></div></div>
            <em>${n}/${total}</em>
          </div>`
        )
        .join("")}</div>
      <p class="pie-t">${esc(t("pieAhora"))}</p>
    </section>`;
  }

  function datos36h(estado) {
    const inicio = claveHora();
    const clavesSet = new Set();
    const porConcejo = estado.concejos.map((c) => {
      const m = new Map();
      for (const x of horas(c)) {
        m.set(x.h, x);
        if (x.h >= inicio) clavesSet.add(x.h);
      }
      return { zona: zonaDe(c), m };
    });
    const claves = [...clavesSet].sort().slice(0, 36);
    return claves
      .map((h) => {
        const vals = { costa: [], interior: [], montana: [] };
        const todos = [];
        let noches = 0;
        let n = 0;
        for (const c of porConcejo) {
          const x = c.m.get(h);
          if (!x || x.t == null) continue;
          vals[c.zona].push(x.t);
          todos.push(x.t);
          n++;
          if (String(x.c).endsWith("n")) noches++;
        }
        return {
          h,
          costa: media(vals.costa),
          interior: media(vals.interior),
          montana: media(vals.montana),
          min: todos.length ? Math.min(...todos) : null,
          max: todos.length ? Math.max(...todos) : null,
          noche: n && noches / n > 0.5,
        };
      })
      .filter((f) => f.min != null);
  }

  function tarjeta36h(estado) {
    const f = datos36h(estado);
    if (f.length < 2) return "";
    serie36 = f;
    const W = 500;
    const H = 200;
    const iz = 34;
    const de = 104;
    const ar = 12;
    const ab = 24;
    const lo = Math.floor(Math.min(...f.map((x) => x.min)) - 1);
    const hi = Math.ceil(Math.max(...f.map((x) => x.max)) + 1);
    const X = (i) => iz + (i / (f.length - 1)) * (W - iz - de);
    const Y = (v) => ar + (1 - (v - lo) / (hi - lo)) * (H - ar - ab);
    const paso = hi - lo > 14 ? 5 : hi - lo > 7 ? 3 : 2;
    let rej = "";
    for (let v = Math.ceil(lo / paso) * paso; v <= hi; v += paso) {
      rej += `<line class="rejilla" x1="${iz}" x2="${W - de}" y1="${Y(v)}" y2="${Y(v)}"/><text class="eje" x="${iz - 5}" y="${Y(v) + 3}" text-anchor="end">${v}°</text>`;
    }
    let noche = "";
    f.forEach((x, i) => {
      if (x.noche) {
        const x0 = X(Math.max(0, i - 0.5));
        const x1 = X(Math.min(f.length - 1, i + 0.5));
        noche += `<rect class="noche" x="${x0}" y="${ar}" width="${x1 - x0}" height="${H - ar - ab}"/>`;
      }
    });

    // Control de distancia mínima en px SVG pa que "Agora" nunca pise les hores siguientes
    let ultimoX = X(0) + 46;
    const ejeX = f
      .map((x, i) => {
        const hh = x.h.slice(11);
        const posX = X(i);
        if (i === 0) return `<text class="eje" x="${posX}" y="${H - 6}" text-anchor="start">${esc(t("ahora"))}</text>`;
        if (Number(hh) % 6 === 0 && posX >= ultimoX && posX <= W - de - 16) {
          ultimoX = posX + 38;
          return `<text class="eje" x="${posX}" y="${H - 6}" text-anchor="middle">${hh} h</text>`;
        }
        return "";
      })
      .join("");

    const banda = `<path class="banda" d="M${f.map((x, i) => `${X(i)},${Y(x.max)}`).join(" L")} L${f
      .map((x, i) => [i, x])
      .reverse()
      .map(([i, x]) => `${X(i)},${Y(x.min)}`)
      .join(" L")} Z"/>`;
    const lineas = ORDEN_Z.map(
      (z) => `<path class="linea" stroke="${ZONA_COLOR[z]}" d="M${f.map((x, i) => `${X(i)},${Y(x[z])}`).join(" L")}"/>`
    ).join("");

    const zonasTxt = t("zonas");
    const finales = ORDEN_Z.map((z) => ({ z, y: Y(f[f.length - 1][z]), v: f[f.length - 1][z] })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < finales.length; i++) {
      if (finales[i].y - finales[i - 1].y < 14) finales[i].y = finales[i - 1].y + 14;
    }
    const etiquetas = finales
      .map(
        ({ z, y, v }) =>
          `<circle cx="${X(f.length - 1)}" cy="${Y(v)}" r="3.2" fill="${ZONA_COLOR[z]}"/><text class="etq" x="${X(f.length - 1) + 7}" y="${y + 4}">${fmt(v)} ${esc(zonasTxt[z])}</text>`
      )
      .join("");

    const minM = f.reduce((a, b) => (b.montana < a.montana ? b : a));
    const maxC = f.reduce((a, b) => (b.costa > a.costa ? b : a));
    const cuando = (h) => t("graf36Cuando")(nombreDia(h.slice(0, 10)).toLowerCase(), h.slice(11));
    return `<section class="tarjeta">
      <h3>${esc(t("graf36Tit"))}</h3>
      <p class="resumen">${esc(
        t("graf36Resumen")({
          minM: fmt(minM.montana),
          cuandoMin: cuando(minM.h),
          maxC: fmt(maxC.costa),
          cuandoMax: cuando(maxC.h),
        })
      )}</p>
      <div class="leyenda-z">${ORDEN_Z.map(
        (z) => `<span><span class="punto-z" style="background:${ZONA_COLOR[z]}"></span>${esc(zonasTxt[z])}</span>`
      ).join("")}<span><span class="punto-z" style="background:#8FA0AD;opacity:.5"></span>${esc(t("rangoAsturias"))}</span></div>
      <div class="grafica" id="g36">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("graf36Aria"))}">${noche}${rej}${banda}${lineas}${etiquetas}${ejeX}
          <line class="cruz" id="g36-cruz" y1="${ar}" y2="${H - ab}" visibility="hidden"/>
        </svg>
        <div class="globo" id="g36-globo" hidden></div>
      </div>
      <p class="pie-t">${esc(t("graf36Pie"))}</p>
    </section>`;
  }

  function activarGrafica36h() {
    const caja = document.getElementById("g36");
    if (!caja || !serie36) return;
    const svgG = caja.querySelector("svg");
    const cruz = document.getElementById("g36-cruz");
    const globo = document.getElementById("g36-globo");
    const vb = svgG.viewBox.baseVal;
    const iz = 34;
    const de = 104;
    const f = serie36;
    const zonasTxt = t("zonas");

    const mover = (ev) => {
      const r = svgG.getBoundingClientRect();
      const xs = ((ev.clientX - r.left) / r.width) * vb.width;
      const i = Math.max(0, Math.min(f.length - 1, Math.round(((xs - iz) / (vb.width - iz - de)) * (f.length - 1))));
      const x = iz + (i / (f.length - 1)) * (vb.width - iz - de);
      cruz.setAttribute("x1", x);
      cruz.setAttribute("x2", x);
      cruz.setAttribute("visibility", "visible");
      const d = f[i];
      globo.innerHTML = `<b>${esc(nombreDia(d.h.slice(0, 10)))}, ${d.h.slice(11)}:00</b>${ORDEN_Z.map(
        (z) => `<span class="punto-z" style="background:${ZONA_COLOR[z]}"></span>${esc(zonasTxt[z])} ${fmt(d[z])}`
      ).join("<br>")}<br><span style="color:var(--suave)">${esc(t("asturiasResumen")(fmt(d.min), fmt(d.max)))}</span>`;
      globo.hidden = false;
      const px = (x / vb.width) * r.width;
      globo.style.left = `${Math.min(Math.max(px - 70, 0), Math.max(0, r.width - 155))}px`;
      globo.style.top = "-8px";
      globo.style.transform = "translateY(-100%)";
    };
    const ocultar = () => {
      cruz.setAttribute("visibility", "hidden");
      globo.hidden = true;
    };
    svgG.addEventListener("pointermove", mover);
    svgG.addEventListener("pointerdown", mover);
    svgG.addEventListener("pointerleave", ocultar);
  }

  function tarjetaTexto(R) {
    const tx = R.texto || {};
    const dias = ["hoy", "manana"].filter((d) => tx[d]);
    if (!dias.length) return "";
    const elegido = tx[textoElegido] ? textoElegido : dias[0];
    const dTx = tx[elegido];
    const relevante = dTx.fenomenos && !/^no se esperan/i.test(dTx.fenomenos);
    const elab = dTx.elaborado ? fmtFechaHoraMadrid(dTx.elaborado) : "";
    return `<section class="tarjeta">
      <h3>${esc(t("predAemetTit"))}</h3>
      ${
        dias.length > 1
          ? `<div class="pestanas">${dias
              .map(
                (d) =>
                  `<button type="button" data-dia="${d}" aria-selected="${d === elegido}">${esc(
                    d === "hoy" ? t("hoy") : t("manana")
                  )}</button>`
              )
              .join("")}</div>`
          : ""
      }
      ${relevante ? `<p class="destacado">⚠️ ${esc(dTx.fenomenos)}</p>` : ""}
      <p class="texto-aemet">${esc(dTx.prediccion)}</p>
      <p class="pie-t">${esc(elegido === "hoy" ? t("paraHoy") : t("paraManana"))}${
      elab ? ` · ${esc(t("elaboradaEl")(elab))}` : ""
    } · ${esc(t("fuente"))}</p>
    </section>`;
  }

  function difNormal(v, n) {
    if (v == null || n == null) return "";
    const d = Math.round((v - n) * 10) / 10;
    const cls = Math.abs(d) < 1 ? "igual" : d > 0 ? "calor" : "frio";
    const txt = Math.abs(d) < 1 ? t("normalTag") : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1).replace(".", ",")}°`;
    return `<span class="dif ${cls}">${txt}</span>`;
  }

  function tarjetaNormal(R) {
    const est = (R.estaciones || []).filter((e) => e.obs && e.normal);
    if (!est.length) return "";
    const t1 = (x) => (x == null ? "–" : `${Number(x).toFixed(1).replace(".", ",")}°`);
    const horaRef = fmtHoraMadrid(est[0].obs.hora);
    const mesNombre = R.mes_num ? t("meses")[R.mes_num - 1] : R.mes || "";
    return `<section class="tarjeta">
      <h3>${esc(t("normalTit"))}</h3>
      <div class="normal">
        <div class="fila cab"><span></span><span>${esc(t("normalAhora"))}</span><span>${esc(t("normalMin"))}</span><span>${esc(t("normalMax"))}</span></div>
        ${est
          .map((e) => {
            const hEst = fmtHoraMadrid(e.obs.hora);
            const sufHora = hEst && hEst !== horaRef ? `<small>${esc(hEst)}</small>` : "";
            return `<div class="fila">
              <b>${esc(traducirEstacion(e.clave, e.nombre))}${sufHora}</b>
              <span class="v">${t1(e.obs.ahora)}</span>
              <span>${t1(e.obs.min_hoy)} ${difNormal(e.obs.min_hoy, e.normal.min)}<small>${esc(t("normalTag"))} ${t1(e.normal.min)}</small></span>
              <span>${t1(e.obs.max_hoy)} ${difNormal(e.obs.max_hoy, e.normal.max)}<small>${esc(t("normalTag"))} ${t1(e.normal.max)}</small></span>
            </div>`;
          })
          .join("")}
      </div>
      <p class="pie-t">${esc(t("normalPie")({ hora: horaRef, mes: mesNombre }))}</p>
    </section>`;
  }

  function tarjetaMontana(R) {
    const m = R.montana;
    if (!m) return "";
    const nieve = (m.precipitacion || "").match(/cota de nieve[^.]*\./i);
    const fila = (ic, tit, txt) => (txt ? `<p class="mt"><span>${ic}</span><span><b>${esc(tit)}.</b> ${esc(txt)}</span></p>` : "");
    return `<section class="tarjeta">
      <h3>${esc(t("montanaTit"))}</h3>
      <div class="chips-m">${m.isocero ? `<span>${esc(t("isocero"))}: <b>${esc(m.isocero)}</b></span>` : ""}${
      nieve ? `<span>❄️ ${esc(nieve[0].replace(/\.$/, ""))}</span>` : ""
    }</div>
      ${fila("🌧️", t("precipitacion"), m.precipitacion)}
      ${
        m.cielo || m.temperaturas || m.viento
          ? `<details class="mas-m"><summary>${esc(t("verPredCompleta"))}</summary>${fila("☁️", t("cieloLbl"), m.cielo)}${fila(
              "🌡️",
              t("tempLbl"),
              m.temperaturas
            )}${fila("💨", t("vientoLbl"), m.viento)}</details>`
          : ""
      }
      ${
        (m.lugares || []).length
          ? `<div class="lugares"><div class="fila cab"><span>${esc(t("lugarCol"))}</span><span>${esc(t("minCol"))}</span><span>${esc(
              t("maxCol")
            )}</span><span>${esc(t("sensCol"))}</span></div>
              ${m.lugares
                .map(
                  (l) =>
                    `<div class="fila"><span>${esc(l.nombre)} <small>${esc(l.altitud || "")}</small></span><span>${fmt(l.min)}</span><span class="v">${fmt(
                      l.max
                    )}</span><span>${fmt(l.st_min)}</span></div>`
                )
                .join("")}</div>`
          : ""
      }
      <p class="pie-t">${esc(t("montanaPie"))}</p>
    </section>`;
  }

  function enlazarAvisos(estado) {
    const slot = panelEl.querySelector("#card-avisos");
    if (!slot) return;
    const mas = slot.querySelector(".ver-avisos");
    if (mas) {
      mas.addEventListener("click", () => {
        avisosAbiertos = !avisosAbiertos;
        slot.innerHTML = tarjetaAvisos(estado.region || {});
        enlazarAvisos(estado);
      });
    }
  }

  function enlazarTexto(estado) {
    const slot = panelEl.querySelector("#card-texto");
    if (!slot) return;
    slot.querySelectorAll(".pestanas button").forEach((b) =>
      b.addEventListener("click", () => {
        textoElegido = b.dataset.dia;
        slot.innerHTML = tarjetaTexto(estado.region || {});
        enlazarTexto(estado);
      })
    );
  }

  function pintarPanel(estado) {
    if (!estado) return;
    const R = estado.region || {};
    if (!panelEl.querySelector("#card-avisos")) {
      panelEl.innerHTML = `
        <div id="card-avisos" class="slot-ancho"></div>
        <div id="card-dias"></div>
        <div id="card-sol"></div>
        <div id="card-ahora"></div>
        <div id="card-36h" class="slot-ancho"></div>
        <div id="card-texto"></div>
        <div id="card-normal"></div>
        <div id="card-montana"></div>`;
    }
    const setSlot = (id, html) => {
      const slot = panelEl.querySelector(`#${id}`);
      slot.innerHTML = html;
      slot.hidden = !html;
    };
    setSlot("card-avisos", tarjetaAvisos(R));
    setSlot("card-dias", tarjetaDias(estado));
    setSlot("card-sol", tarjetaSol());
    setSlot("card-ahora", tarjetaAhora(estado));
    setSlot("card-36h", tarjeta36h(estado));
    setSlot("card-texto", tarjetaTexto(R));
    setSlot("card-normal", tarjetaNormal(R));
    setSlot("card-montana", tarjetaMontana(R));

    panelEl.querySelectorAll("[data-codigo]").forEach((b) =>
      b.addEventListener("click", () => onSelectConcejo(b.dataset.codigo))
    );
    activarGrafica36h();
    enlazarAvisos(estado);
    enlazarTexto(estado);
  }

  return { pintarPanel };
}
