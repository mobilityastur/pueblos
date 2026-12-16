"""Información regional de AEMET para el panel de la app:
avisos, predicción en texto para Asturias, comparación con lo normal y montaña.

Cada fuente tiene su frecuencia y se guarda en la caché, de modo que si una
petición falla se sigue mostrando el último dato válido.
"""
import io
import json
import re
import tarfile
import time
import unicodedata
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta
from urllib.parse import quote
from zoneinfo import ZoneInfo

BASE = "https://opendata.aemet.es/opendata/api"
UA = "mobilityastur-pueblos/1.0 (+https://github.com/mobilityastur/pueblos)"
MADRID = ZoneInfo("Europe/Madrid")
CAP = {"c": "urn:oasis:names:tc:emergency:cap:1.2"}

# (clave, nombre visible, estación de observación, estación de valores normales)
ESTACIONES = [
    ("oviedo", "Uviéu", "1249X", "1249I"),
    ("gijon", "Xixón", "1208H", "1208H"),
    ("aeropuerto", "Aeropuertu", "1212E", "1212E"),
]
CADA = {
    "avisos": 25 * 60,
    "texto": 3600,
    "obs": 3600,
    "montana": 3 * 3600,
    "normales": 365 * 86400,
}
MESES = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]
REINTENTOS = 3
ESPERA_429_S = 10
ESPERA_ERR_S = 3


def _pedir(url, cabeceras=None):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(cabeceras or {})})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read()


def _pedir_con_reintentos(url, cabeceras=None):
    """Reintenta peticiones ante 429 o errores transitorios (5xx / red)."""
    for intento in range(REINTENTOS):
        try:
            return _pedir(url, cabeceras)
        except urllib.error.HTTPError as e:
            if intento == REINTENTOS - 1:
                raise
            if e.code == 429:
                time.sleep(ESPERA_429_S * (intento + 1))
            elif e.code >= 500:
                time.sleep(ESPERA_ERR_S * (intento + 1))
            else:
                raise
        except (urllib.error.URLError, TimeoutError):
            if intento == REINTENTOS - 1:
                raise
            time.sleep(ESPERA_ERR_S * (intento + 1))


def _aemet_bruto(ruta, clave, pausa):
    """Hace la petición en dos pasos de AEMET y devuelve los bytes de 'datos'."""
    pausa()
    raw_meta = _pedir_con_reintentos(BASE + ruta, {"api_key": clave, "Accept": "application/json"})
    meta = json.loads(raw_meta.decode("utf-8", "replace"))
    if meta.get("estado") != 200 or not meta.get("datos"):
        raise RuntimeError(f"AEMET: {meta.get('estado')} {meta.get('descripcion')}")
    pausa()
    return _pedir_con_reintentos(meta["datos"])


def _json_iso(b):
    return json.loads(b.decode("iso-8859-15"))


def _sin_tildes(s):
    return unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower()


def _fecha_aware(iso, ref):
    d = datetime.fromisoformat(iso)
    if d.tzinfo is None:
        d = d.replace(tzinfo=ref.tzinfo or MADRID)
    return d


# ---------- avisos (CAP) ----------
def parsear_avisos(b, ahora):
    """Avisos amarillos, naranjas o rojos vigentes o futuros, uno por zona, fenómeno y día."""
    vistos = {}
    try:
        tar = tarfile.open(fileobj=io.BytesIO(b), mode="r:*")
    except tarfile.TarError:
        return []
    for m in tar.getmembers():
        if not m.isfile() or not m.name.endswith(".xml"):
            continue
        try:
            raiz = ET.parse(tar.extractfile(m)).getroot()
        except ET.ParseError:
            continue
        tipo = raiz.findtext("c:msgType", namespaces=CAP) or ""
        enviado = raiz.findtext("c:sent", namespaces=CAP) or ""
        for info in raiz.findall("c:info", CAP):
            if info.findtext("c:language", namespaces=CAP) != "es-ES":
                continue
            params = {
                p.findtext("c:valueName", namespaces=CAP): p.findtext("c:value", namespaces=CAP)
                for p in info.findall("c:parameter", CAP)
            }
            nivel = (params.get("AEMET-Meteoalerta nivel") or "").lower()
            fen = (info.findtext("c:eventCode/c:value", namespaces=CAP) or ";").split(";")
            area = info.find("c:area", CAP)
            zona = area.findtext("c:areaDesc", namespaces=CAP) if area is not None else ""
            codzona = area.findtext("c:geocode/c:value", namespaces=CAP) if area is not None else zona
            onset = info.findtext("c:onset", namespaces=CAP) or ""
            expires = info.findtext("c:expires", namespaces=CAP) or ""
            clave = (codzona, fen[0], onset[:10])
            previo = vistos.get(clave)
            if previo and previo["_enviado"] >= enviado:
                continue
            vistos[clave] = {
                "_enviado": enviado,
                "_tipo": tipo,
                "codigo": fen[0].strip(),
                "nivel": nivel,
                "fenomeno": (fen[1] if len(fen) > 1 else "").strip(),
                "zona": zona.replace("Costa - ", "Costa: "),
                "desde": onset,
                "hasta": expires,
                "texto": (info.findtext("c:description", namespaces=CAP) or "").strip(),
                "probabilidad": params.get("AEMET-Meteoalerta probabilidad") or "",
            }
    avisos = []
    for a in vistos.values():
        if a["_tipo"] == "Cancel" or a["nivel"] not in ("amarillo", "naranja", "rojo"):
            continue
        try:
            if a["hasta"] and _fecha_aware(a["hasta"], ahora) < ahora:
                continue
        except ValueError:
            pass
        avisos.append({k: v for k, v in a.items() if not k.startswith("_")})
    orden = {"rojo": 0, "naranja": 1, "amarillo": 2}
    avisos.sort(key=lambda a: (a["desde"], orden.get(a["nivel"], 3), a["zona"]))
    return avisos


# ---------- predicción en texto para Asturias ----------
def _inferir_fecha(dia_num, mes_txt=None, anio_txt=None, elaborado_iso=""):
    """Construye YYYY-MM-DD para un boletín usando día/mes explícitos y su fecha de elaboración."""
    if not dia_num:
        return None
    elab_date = None
    if elaborado_iso and len(elaborado_iso) >= 10:
        try:
            elab_date = date.fromisoformat(elaborado_iso[:10])
        except ValueError:
            elab_date = None

    mes_num = None
    if mes_txt:
        mes_norm = _sin_tildes(mes_txt)
        if mes_norm in MESES:
            mes_num = MESES.index(mes_norm) + 1

    if anio_txt and mes_num:
        try:
            return date(int(anio_txt), mes_num, int(dia_num)).isoformat()
        except ValueError:
            return None

    if not elab_date:
        return None

    if mes_num:
        anio = elab_date.year
        if elab_date.month == 12 and mes_num == 1:
            anio += 1
        elif elab_date.month == 1 and mes_num == 12:
            anio -= 1
        try:
            return date(anio, mes_num, int(dia_num)).isoformat()
        except ValueError:
            return None

    # Sin mes explícito: buscar el mes cercano alrededor de elab_date (actual, siguiente, anterior)
    candidatos = []
    for delta_m in (0, 1, -1):
        m = elab_date.month + delta_m
        y = elab_date.year
        if m > 12:
            m -= 12
            y += 1
        elif m < 1:
            m += 12
            y -= 1
        try:
            cand = date(y, m, int(dia_num))
        except ValueError:
            continue
        dif = (cand - elab_date).days
        if -1 <= dif <= 7:
            candidatos.append((abs(dif), cand))
    if not candidatos:
        return None
    candidatos.sort(key=lambda x: x[0])
    return candidatos[0][1].isoformat()


def parsear_texto(b):
    t = b.decode("iso-8859-15").replace("\r", "")
    valido = re.search(
        r"V[ÁA]LIDA\s+PARA\s+EL\s+\S+\s+(\d{1,2})(?:\s+DE\s+([A-ZÁÉÍÓÚÑ]+))?(?:\s+DE\s+(\d{4}))?",
        t,
        re.I,
    )
    elab = re.search(
        r"D[ÍI]A\s+(\d{1,2})\s+DE\s+(\w+)\s+DE\s+(\d{4})\s+A LAS\s+(\d{1,2}:\d{2})",
        t,
        re.I,
    )

    def seccion(ini, fin):
        m = re.search(ini + r"\s*\n(.*?)(?=" + fin + r"|\Z)", t, re.S | re.I)
        return re.sub(r"\s+", " ", m.group(1)).strip() if m else ""

    elaborado = ""
    if elab:
        mes_n = _sin_tildes(elab.group(2))
        mes = MESES.index(mes_n) + 1 if mes_n in MESES else None
        if mes:
            elaborado = f"{elab.group(3)}-{mes:02d}-{int(elab.group(1)):02d}T{elab.group(4).zfill(5)}"

    dia_num = int(valido.group(1)) if valido else None
    fecha = _inferir_fecha(
        dia_num,
        valido.group(2) if valido else None,
        valido.group(3) if valido else None,
        elaborado,
    )
    return {
        "fecha": fecha,
        "dia": dia_num,
        "elaborado": elaborado,
        "fenomenos": seccion(r"A\.-\s*FEN[ÓO]MENOS SIGNIFICATIVOS", r"\n\s*B\.-"),
        "prediccion": seccion(r"B\.-\s*PREDICCI[ÓO]N", r"\n\s*C\.-"),
    }


def _normalizar_fecha_texto(t):
    if not t or not t.get("prediccion"):
        return None
    fecha = t.get("fecha")
    if not fecha and t.get("dia"):
        fecha = _inferir_fecha(t.get("dia"), None, None, t.get("elaborado") or "")
        if fecha:
            t = {**t, "fecha": fecha}
    return t if fecha else None


def elegir_textos(textos_o_mapa, ahora_local):
    """Elige predicción de hoy y mañana por fecha ISO completa YYYY-MM-DD."""
    hoy_iso = ahora_local.date().isoformat()
    man_iso = (ahora_local.date() + timedelta(days=1)).isoformat()

    por_fecha = {}
    if isinstance(textos_o_mapa, dict):
        items = textos_o_mapa.values()
    else:
        items = textos_o_mapa or []

    for raw in items:
        t = _normalizar_fecha_texto(raw)
        if not t:
            continue
        f = t["fecha"]
        prev = por_fecha.get(f)
        if prev is None or (t.get("elaborado") or "") >= (prev.get("elaborado") or ""):
            por_fecha[f] = t

    salida = {}
    if hoy_iso in por_fecha:
        salida["hoy"] = por_fecha[hoy_iso]
    if man_iso in por_fecha:
        salida["manana"] = por_fecha[man_iso]
    return salida


# ---------- observación frente a valores normales ----------
def parsear_obs(b, hoy_local):
    regs = _json_iso(b)
    hoy = [
        r
        for r in regs
        if datetime.strptime(r["fint"], "%Y-%m-%dT%H:%M:%S%z").astimezone(MADRID).date() == hoy_local
    ]
    ult = regs[-1] if regs else {}
    maxs = [r.get("tamax", r.get("ta")) for r in hoy if r.get("tamax", r.get("ta")) is not None]
    mins = [r.get("tamin", r.get("ta")) for r in hoy if r.get("tamin", r.get("ta")) is not None]
    return {
        "hora": ult.get("fint"),
        "ahora": ult.get("ta"),
        "max_hoy": max(maxs) if maxs else None,
        "min_hoy": min(mins) if mins else None,
        "lluvia_hoy": round(sum(r.get("prec") or 0 for r in hoy), 1) if hoy else None,
    }


def parsear_normales(b):
    """Medias mensuales 1991-2020 de máximas, mínimas y temperatura media, por mes."""
    salida = {}
    for m in _json_iso(b):
        try:
            mes = int(m.get("mes"))
        except (TypeError, ValueError):
            continue
        if 1 <= mes <= 12:
            num = lambda k: float(m[k]) if m.get(k) not in (None, "", "-") else None
            salida[str(mes)] = {"max": num("tm_max_md"), "min": num("tm_min_md"), "media": num("tm_mes_md")}
    return salida


# ---------- montaña: Picos de Europa ----------
def parsear_montana(b):
    m = _json_iso(b)[0]
    secc = {s.get("nombre"): s for s in m.get("seccion", [])}
    pred = {a.get("nombre"): a.get("texto") for a in (secc.get("prediccion") or {}).get("apartado", [])}
    libre = {a.get("nombre"): a.get("texto") for a in (secc.get("atmosferalibre") or {}).get("apartado", [])}
    lugares = [
        {
            "nombre": l.get("nombre"),
            "altitud": l.get("altitud"),
            "min": l.get("minima"),
            "max": l.get("maxima"),
            "st_min": l.get("stminima"),
        }
        for l in (secc.get("sensacion_termica") or {}).get("lugar", [])
    ]
    return {
        "cielo": pred.get("nubosidad"),
        "precipitacion": pred.get("pcp"),
        "tormentas": pred.get("tormentas"),
        "temperaturas": pred.get("temperatura"),
        "viento": pred.get("viento"),
        "isocero": libre.get("isocero"),
        "lugares": lugares,
    }


# ---------- todo junto ----------
def obtener_region(clave, previo, ahora, pausa, errores):
    """Devuelve (region para estado.json, caché nueva de fuentes, refrescos_ok)."""
    cache = dict(previo or {})
    ahora_local = ahora.astimezone(MADRID)
    hoy_iso = ahora_local.date().isoformat()
    refrescos_ok = 0

    def toca(nombre, frecuencia):
        ts = (cache.get(nombre) or {}).get("ts")
        return not ts or (ahora - datetime.fromisoformat(ts)).total_seconds() >= frecuencia

    def guardar(nombre, datos):
        cache[nombre] = {"ts": ahora.isoformat(), "datos": datos}

    def intentar(nombre, frecuencia, funcion):
        nonlocal refrescos_ok
        if not clave or not toca(nombre, frecuencia):
            return None
        try:
            datos = funcion()
            guardar(nombre, datos)
            refrescos_ok += 1
            return datos
        except Exception as e:  # noqa: BLE001 - se mantiene el dato anterior
            errores.append(f"{nombre}: {e}")
            return None

    # Caché deslizante por fecha ISO para no perder el boletín de mañana de ayer si /hoy viene caducado
    textos_por_fecha = {}
    for f, t in (cache.get("textos_por_fecha") or {}).items():
        tn = _normalizar_fecha_texto(t)
        if tn and tn["fecha"] >= hoy_iso:
            textos_por_fecha[tn["fecha"]] = tn

    # Migrar entradas heredadas texto_hoy / texto_manana de caché previa
    for legacy_key in ("texto_hoy", "texto_manana"):
        tn = _normalizar_fecha_texto((cache.get(legacy_key) or {}).get("datos"))
        if tn and tn["fecha"] >= hoy_iso:
            prev = textos_por_fecha.get(tn["fecha"])
            if prev is None or (tn.get("elaborado") or "") >= (prev.get("elaborado") or ""):
                textos_por_fecha[tn["fecha"]] = tn

    intentar("avisos", CADA["avisos"], lambda: parsear_avisos(_aemet_bruto("/avisos_cap/ultimoelaborado/area/63", clave, pausa), ahora))
    for nombre_tx, ruta_tx in (("texto_hoy", "/prediccion/ccaa/hoy/ast"), ("texto_manana", "/prediccion/ccaa/manana/ast")):
        nuevo_tx = intentar(nombre_tx, CADA["texto"], lambda r=ruta_tx: parsear_texto(_aemet_bruto(r, clave, pausa)))
        tn = _normalizar_fecha_texto(nuevo_tx)
        if tn and tn["fecha"] >= hoy_iso:
            prev = textos_por_fecha.get(tn["fecha"])
            if prev is None or (tn.get("elaborado") or "") >= (prev.get("elaborado") or ""):
                textos_por_fecha[tn["fecha"]] = tn

    cache["textos_por_fecha"] = {f: t for f, t in textos_por_fecha.items() if f >= hoy_iso}

    intentar("montana", CADA["montana"], lambda: parsear_montana(_aemet_bruto("/prediccion/especifica/" + quote("montaña") + "/pasada/area/peu1/dia/0", clave, pausa)))
    for cl, _, obs, norm in ESTACIONES:
        intentar(f"obs_{cl}", CADA["obs"], lambda obs=obs: parsear_obs(_aemet_bruto(f"/observacion/convencional/datos/estacion/{obs}", clave, pausa), ahora_local.date()))
        intentar(f"normales_{cl}", CADA["normales"], lambda norm=norm: parsear_normales(_aemet_bruto(f"/valores/climatologicos/normales/estacion/{norm}", clave, pausa)))

    dato = lambda n: (cache.get(n) or {}).get("datos")
    # Los avisos guardados se vuelven a filtrar por si alguno ha caducado desde entonces
    avisos = [a for a in dato("avisos") or [] if not a.get("hasta") or _fecha_aware(a["hasta"], ahora) >= ahora]
    mes = str(ahora_local.month)
    estaciones = []
    for cl, nombre, _, _ in ESTACIONES:
        o = dato(f"obs_{cl}")
        n = (dato(f"normales_{cl}") or {}).get(mes)
        if o and o.get("hora") and datetime.strptime(o["hora"], "%Y-%m-%dT%H:%M:%S%z").astimezone(MADRID).date() != ahora_local.date():
            o = None  # observación de otro día: no vale para comparar
        if o or n:
            estaciones.append({"clave": cl, "nombre": nombre, "obs": o, "normal": n})

    region = {
        "avisos": avisos,
        "texto": elegir_textos(cache["textos_por_fecha"], ahora_local),
        "estaciones": estaciones,
        "montana": dato("montana"),
        "mes": MESES[ahora_local.month - 1],
        "mes_num": ahora_local.month,
    }
    return region, cache, refrescos_ok
