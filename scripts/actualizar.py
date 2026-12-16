#!/usr/bin/env python3
"""Genera estado.json para Pueblos de Asturias.

Para cada uno de los 78 concejos de Asturias (códigos INE/AEMET en data/concejos.json)
descarga la predicción diaria y horaria y junta los datos regionales desde region.py.

Uso: python3 scripts/actualizar.py --salida out [--previo carpeta_con_cache] [--solo-si-cambia]
Solo biblioteca estándar. La clave de AEMET va en la variable AEMET_API_KEY.
"""
import argparse
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
import region  # noqa: E402  (información regional: avisos, texto, estaciones, montaña)

RAIZ = Path(__file__).resolve().parent.parent
UA = "mobilityastur-pueblos/1.0 (+https://github.com/mobilityastur/pueblos)"
URL_MUNICIPIOS = "https://opendata.aemet.es/opendata/api/maestro/municipios"
URL_PREDICCION = "https://opendata.aemet.es/opendata/api/prediccion/especifica/municipio/diaria/{codigo}"
URL_HORARIA = "https://opendata.aemet.es/opendata/api/prediccion/especifica/municipio/horaria/{codigo}"
HORAS = 36                # horas de predicción horaria que guardamos desde la hora actual
HORARIA_CADA_S = 2 * 3600 # la horaria de AEMET se actualiza cada ~2-3 h
DIARIA_CADA_S = 3 * 3600  # la diaria (5 días) cambia poco: se pide cada 3 horas
LOTE_HORARIA = 20
LOTE_DIARIA = 15
PAUSA_S = 2.0             # AEMET limita las peticiones: vamos despacio
REINTENTOS = 3
ESPERA_429_S = 10
PRESUPUESTO_S = 17 * 60   # tiempo máximo de descargas; después publicamos lo que haya
DIAS = 5


def get_json(url, cabeceras=None, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(cabeceras or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
    for codificacion in ("utf-8", "latin-1"):
        try:
            return json.loads(raw.decode(codificacion))
        except UnicodeDecodeError:
            continue
    raise ValueError("respuesta no decodificable")


def aemet(url, clave):
    """La API de AEMET responde con una URL 'datos' donde está el contenido real."""
    meta = get_json(url, {"api_key": clave, "Accept": "application/json"})
    if meta.get("estado") != 200 or "datos" not in meta:
        raise RuntimeError(f"AEMET: {meta.get('estado')} {meta.get('descripcion')}")
    return get_json(meta["datos"])


def con_reintentos(url, clave, inicio=None):
    """Reintenta cuando AEMET responde 429 (demasiadas peticiones), esperando cada vez más."""
    t0 = time.monotonic() if inicio is None else inicio
    for intento in range(REINTENTOS):
        if time.monotonic() - t0 > PRESUPUESTO_S:
            raise TimeoutError("presupuesto de tiempo agotado")
        time.sleep(PAUSA_S)
        try:
            return aemet(url, clave)
        except urllib.error.HTTPError as e:
            if e.code != 429 or intento == REINTENTOS - 1:
                raise
            time.sleep(ESPERA_429_S * (intento + 1))


ARTICULOS = {"el", "la", "los", "las", "l"}


def normalizar(texto):
    """'Las Regueras', 'Regueras (Las)' y 'Regueras, Las' quedan igual: 'regueras'."""
    sin_tildes = unicodedata.normalize("NFD", texto or "").encode("ascii", "ignore").decode()
    palabras = re.sub(r"[^a-z0-9]+", " ", sin_tildes.lower()).split()
    return " ".join(w for w in palabras if w not in ARTICULOS)


def claves_nombre(nombre):
    """AEMET puede dar nombres dobles ('Gijón/Xixón'): vale cualquiera de las partes."""
    return {normalizar(parte) for parte in re.split(r"[/]", nombre or "") if parte.strip()}


def parsear_coordenada(valor):
    """AEMET puede dar la coordenada en decimal, en DDMMSS+letra (433602N)
    o en grados, minutos y segundos (43° 36' 02" N). Devuelve grados decimales."""
    if valor is None:
        return None
    if isinstance(valor, (int, float)):
        return float(valor)
    s = str(valor).strip().replace(",", ".")
    if re.fullmatch(r"-?\d+(\.\d+)?", s):
        return float(s)
    signo = -1 if re.search(r"[SWO]\s*$", s, re.I) else 1
    m = re.fullmatch(r"(\d{2,3})(\d{2})(\d{2}(?:\.\d+)?)\s*[NSEWO]?", s, re.I)
    if m:
        return signo * (int(m[1]) + int(m[2]) / 60 + float(m[3]) / 3600)
    m = re.fullmatch(r"(-?\d{1,3})\s*[°º]?\s*(\d{1,2})?\s*['′]?\s*(\d{1,2}(?:\.\d+)?)?\s*[\"″]?\s*[NSEWO]?", s, re.I)
    if m:
        grados = abs(float(m[1])) + float(m[2] or 0) / 60 + float(m[3] or 0) / 3600
        return signo * grados if m[1][0] != "-" else -grados
    try:
        return float(s.rstrip("NSEWOnsewo "))
    except ValueError:
        return None


def resumir_dia(dia):
    cielos = [c for c in dia.get("estadoCielo") or [] if (c.get("value") or c.get("descripcion"))]
    # Cielo general del día: el que no tiene periodo, o el de 00-24, o el primero con dato
    cielo = (
        next((c for c in cielos if not c.get("periodo")), None)
        or next((c for c in cielos if c.get("periodo") == "00-24"), None)
        or (cielos[0] if cielos else {})
    )
    # Y el de cada tramo horario (00-06, 06-12...), para mostrar el del momento si falta horaria
    tramos = {
        (c.get("periodo") or ""): {"c": c.get("value") or "", "d": str(c.get("descripcion") or "").strip()}
        for c in cielos
    }
    probs = [float(p.get("value") or 0) for p in dia.get("probPrecipitacion") or [] if str(p.get("value", "")).strip() != ""]
    temp = dia.get("temperatura") or {}
    return {
        "fecha": (dia.get("fecha") or "")[:10],
        "max": temp.get("maxima"),
        "min": temp.get("minima"),
        "cielo": str(cielo.get("descripcion") or "").strip(),
        "codigoCielo": cielo.get("value") or "",
        "cielos": tramos,
        "lluvia": max(probs) if probs else None,
    }


def parsear_prediccion(datos, hoy_madrid=None):
    """datos: lista con un elemento por municipio; cogemos el primero.
    Descartamos los días anteriores a hoy (la API puede devolver el día en curso desde la noche anterior)."""
    if not datos:
        return None
    if hoy_madrid is None:
        hoy_madrid = datetime.now(timezone.utc).astimezone(ZoneInfo("Europe/Madrid")).date().isoformat()
    dias = (datos[0].get("prediccion") or {}).get("dia") or []
    resumen = [r for r in (resumir_dia(d) for d in dias) if r["fecha"] >= hoy_madrid][:DIAS]
    return {"elaborado": datos[0].get("elaborado"), "dias": resumen} if resumen else None


def numero(v):
    """AEMET da números como texto; 'Ip' (inapreciable) cuenta como 0."""
    if v is None or str(v).strip() == "":
        return None
    if str(v).strip().lower() == "ip":
        return 0.0
    try:
        return float(str(v).replace(",", "."))
    except ValueError:
        return None


def limpiar_num(v):
    """Convierte floats enteros (12.0 -> 12) para compactar JSON."""
    if isinstance(v, bool) or v is None:
        return v
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v


def parsear_horaria(datos, desde):
    """Lista de horas [{h:'AAAA-MM-DDTHH', t, c, d, p, mm}] a partir de la hora 'desde'."""
    if not datos:
        return []
    horas = []
    for dia in (datos[0].get("prediccion") or {}).get("dia") or []:
        fecha = (dia.get("fecha") or "")[:10]
        cielo = {x["periodo"]: x for x in dia.get("estadoCielo") or [] if x.get("periodo")}
        lluvia_mm = {x["periodo"]: x.get("value") for x in dia.get("precipitacion") or [] if x.get("periodo")}
        probs = [x for x in dia.get("probPrecipitacion") or [] if len(str(x.get("periodo", ""))) == 4]
        for x in dia.get("temperatura") or []:
            hh = str(x.get("periodo") or "").zfill(2)
            if not hh.isdigit():
                continue
            h = int(hh)
            prob = None
            for pr in probs:
                a, b = int(pr["periodo"][:2]), int(pr["periodo"][2:])
                dentro = a <= h < b if a < b else (h >= a or h < b)
                if dentro:
                    prob = numero(pr.get("value"))
            cl = cielo.get(hh) or cielo.get(str(h)) or {}
            horas.append({
                "h": f"{fecha}T{hh}",
                "t": numero(x.get("value")),
                "c": cl.get("value") or "",
                "d": str(cl.get("descripcion") or "").strip(),
                "p": prob,
                "mm": numero(lluvia_mm.get(hh)),
            })
    horas.sort(key=lambda x: x["h"])
    return [x for x in horas if x["h"] >= desde][:HORAS]


def compactar_tiempo(tiempo):
    """Compacta la predicción para estado.json manteniendo compatibilidad con objetos."""
    if not tiempo:
        return None
    t2 = {}
    if tiempo.get("elaborado"):
        t2["elaborado"] = tiempo["elaborado"]
    tiene_horas = bool(tiempo.get("horas"))
    dias2 = []
    for idx, d in enumerate(tiempo.get("dias") or []):
        d2 = {
            "fecha": d["fecha"],
            "max": limpiar_num(d.get("max")),
            "min": limpiar_num(d.get("min")),
        }
        if d.get("codigoCielo"):
            d2["codigoCielo"] = d["codigoCielo"]
        if d.get("cielo"):
            d2["cielo"] = str(d["cielo"]).strip()
        if d.get("lluvia") is not None:
            d2["lluvia"] = limpiar_num(d["lluvia"])
        if idx == 0 and not tiene_horas and d.get("cielos"):
            d2["cielos"] = {
                k: {"c": v.get("c") or "", "d": str(v.get("d") or "").strip()}
                for k, v in d["cielos"].items()
                if v
            }
        dias2.append(d2)
    t2["dias"] = dias2
    if tiene_horas:
        hrs = []
        for x in tiempo["horas"]:
            h2 = {"h": x["h"], "t": limpiar_num(x.get("t")), "c": x.get("c") or ""}
            if x.get("p") is not None:
                h2["p"] = limpiar_num(x["p"])
            mm = limpiar_num(x.get("mm"))
            if mm is not None and mm > 0:
                h2["mm"] = mm
            hrs.append(h2)
        t2["horas"] = hrs
    return t2


def cargar_datos_locales(raiz=RAIZ):
    concejos = json.loads((raiz / "data" / "concejos.json").read_text(encoding="utf-8"))
    try:
        nombres_ast = json.loads((raiz / "data" / "nombres_ast.json").read_text(encoding="utf-8"))
    except ValueError as e:  # un error de edición no debe parar la actualización del tiempo
        print(f"AVISO: data/nombres_ast.json no es un JSON válido ({e}); se usan los nombres en castellano")
        nombres_ast = {}
    return concejos, nombres_ast


def _estado_sin_generado(estado_obj):
    return {k: v for k, v in estado_obj.items() if k != "generado"}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--salida", required=True)
    ap.add_argument("--previo", help="carpeta con cache.json y estado.json de la ejecución anterior")
    ap.add_argument("--solo-si-cambia", action="store_true", help="marca .sin_cambios si estado.json no cambia")
    args = ap.parse_args(argv)

    inicio = time.monotonic()
    ahora = datetime.now(timezone.utc)
    ahora_madrid = ahora.astimezone(ZoneInfo("Europe/Madrid"))
    hoy_madrid = ahora_madrid.date().isoformat()
    hora_madrid = ahora_madrid.strftime("%Y-%m-%dT%H")

    clave = os.environ.get("AEMET_API_KEY", "").strip()
    salida = Path(args.salida)
    salida.mkdir(parents=True, exist_ok=True)
    marca_sin_cambios = salida / ".sin_cambios"
    if marca_sin_cambios.exists():
        marca_sin_cambios.unlink()

    cache_previo = {}
    prev_estado_path = None
    if args.previo:
        prev_dir = Path(args.previo)
        if (prev_dir / "cache.json").exists():
            cache_previo = json.loads((prev_dir / "cache.json").read_text(encoding="utf-8"))
        if (prev_dir / "estado.json").exists():
            prev_estado_path = prev_dir / "estado.json"

    concejos_base, nombres_ast = cargar_datos_locales()
    errores = []

    # 1. Códigos y coordenadas: primero desde data/concejos.json y caché previa;
    #    solo consultamos el maestro de AEMET si falta algún código o coordenada.
    codigos = dict(cache_previo.get("_codigos") or {})
    coords = dict(cache_previo.get("_coords") or {})
    for c in concejos_base:
        if c.get("codigo"):
            codigos[c["nombre"]] = c["codigo"]
        if c.get("codigo") and c.get("lat") is not None and c.get("lon") is not None:
            coords[c["codigo"]] = [c["lat"], c["lon"]]

    completos = all(c["nombre"] in codigos and codigos[c["nombre"]] in coords for c in concejos_base)
    maestro = {}
    if not clave:
        errores.append("Falta el secreto AEMET_API_KEY")
    elif not completos:
        try:
            for m in aemet(URL_MUNICIPIOS, clave):
                codigo = str(m.get("id", "")).replace("id", "")
                if codigo.startswith("33"):
                    maestro[codigo] = m
        except Exception as e:  # noqa: BLE001 - seguimos con lo que hubiera
            errores.append(f"maestro municipios: {e}")

    if maestro:
        por_nombre = {}
        for cod, m in maestro.items():
            for k in claves_nombre(m.get("nombre")):
                por_nombre[k] = cod
        for c in concejos_base:
            if c["nombre"] not in codigos:
                cod = next((por_nombre[k] for k in claves_nombre(c["nombre"]) if k in por_nombre), None)
                if cod:
                    codigos[c["nombre"]] = cod
                else:
                    errores.append(f"{c['nombre']}: no aparece en el maestro de AEMET")
        if len(set(codigos.values())) != len(codigos):
            errores.append("hay concejos con el mismo código: revisar nombres")

    # Información regional de AEMET (antes que los concejos: los avisos son lo más urgente)
    info_region, cache_fuentes, region_refrescos = region.obtener_region(
        clave, cache_previo.get("_fuentes"), ahora, lambda: time.sleep(PAUSA_S), errores
    )

    # 2. Qué concejos se renuevan en esta ejecución: solo los caducados, más antiguos primero
    def antiguedad(codigo, campo):
        return (cache_previo.get(codigo) or {}).get(campo) or ""

    def edad_s(ts):
        return (ahora - datetime.fromisoformat(ts)).total_seconds() if ts else None

    activos = [codigos[c["nombre"]] for c in concejos_base if codigos.get(c["nombre"])]

    def horaria_caducada(k):
        prev = cache_previo.get(k) or {}
        edad = edad_s(antiguedad(k, "horas_ts"))
        horas_validas = [x for x in prev.get("horas") or [] if x.get("h", "") >= hora_madrid]
        return not horas_validas or edad is None or edad >= HORARIA_CADA_S

    def diaria_caducada(k):
        prev = cache_previo.get(k) or {}
        edad = edad_s(antiguedad(k, "diaria_ts"))
        return not prev.get("tiempo") or edad is None or edad >= DIARIA_CADA_S

    pedir_horaria = set(sorted((k for k in activos if horaria_caducada(k)), key=lambda k: antiguedad(k, "horas_ts"))[:LOTE_HORARIA])
    pedir_diaria = set(sorted((k for k in activos if diaria_caducada(k)), key=lambda k: antiguedad(k, "diaria_ts"))[:LOTE_DIARIA])

    # 3. Predicción por concejo
    resultado = []
    cache = {}
    pedidas_ok = region_refrescos
    hay_tiempo = lambda: bool(clave) and (time.monotonic() - inicio <= PRESUPUESTO_S)

    for c in concejos_base:
        codigo = codigos.get(c["nombre"])
        if not codigo:
            continue
        ficha = maestro.get(codigo, {})
        lat = parsear_coordenada(ficha.get("latitud")) or (coords.get(codigo) or [None, None])[0]
        lon = parsear_coordenada(ficha.get("longitud")) or (coords.get(codigo) or [None, None])[1]
        if lat is not None and lon is not None:
            coords[codigo] = [lat, lon]
        previo = cache_previo.get(codigo) or {}

        # Predicción diaria (5 días)
        tiempo, diaria_ts = None, previo.get("diaria_ts")
        if hay_tiempo() and codigo in pedir_diaria:
            try:
                tiempo = parsear_prediccion(con_reintentos(URL_PREDICCION.format(codigo=codigo), clave, inicio), hoy_madrid)
                if tiempo:
                    diaria_ts = ahora.isoformat()
                    pedidas_ok += 1
            except Exception as e:  # noqa: BLE001
                errores.append(f"{c['nombre']} (diaria): {e}")
        if tiempo is None and previo.get("tiempo"):
            t_prev = dict(previo["tiempo"])
            dias_filtrados = [d for d in t_prev.get("dias") or [] if d.get("fecha", "") >= hoy_madrid]
            if dias_filtrados:
                t_prev["dias"] = dias_filtrados
                tiempo = t_prev

        # Predicción horaria
        horas, horas_ts = None, previo.get("horas_ts")
        if hay_tiempo() and codigo in pedir_horaria:
            try:
                horas = parsear_horaria(con_reintentos(URL_HORARIA.format(codigo=codigo), clave, inicio), hora_madrid) or None
                if horas:
                    horas_ts = ahora.isoformat()
                    pedidas_ok += 1
            except Exception as e:  # noqa: BLE001
                errores.append(f"{c['nombre']} (horaria): {e}")
        if horas is None:
            horas = [x for x in previo.get("horas") or [] if x.get("h", "") >= hora_madrid] or None

        tiempo_completo = dict(tiempo) if tiempo else None
        if horas:
            tiempo_completo = dict(tiempo_completo or {"dias": []})
            tiempo_completo["horas"] = horas

        if tiempo_completo:
            sin_horas = {k: v for k, v in tiempo_completo.items() if k != "horas"}
            cache[codigo] = {
                "tiempo": sin_horas if sin_horas.get("dias") else None,
                "diaria_ts": diaria_ts if sin_horas.get("dias") else None,
                "horas": horas,
                "horas_ts": horas_ts if horas else None,
            }

        resultado.append({
            "codigo": codigo,
            "nombre": c["nombre"],
            "nombreAst": nombres_ast.get(c["nombre"]) or c["nombre"],
            "tiempo": compactar_tiempo(tiempo_completo),
        })

    ahora_iso = ahora.strftime("%Y-%m-%dT%H:%M:%SZ")
    estado = {
        "generado": ahora_iso,
        "fuentes": {
            "tiempo": {"nombre": "AEMET OpenData", "ok": bool(clave) and not any("AEMET" in e for e in errores)},
        },
        "region": info_region,
        "concejos": resultado,
    }

    cache["_codigos"] = codigos
    cache["_coords"] = coords
    cache["_fuentes"] = cache_fuentes
    if errores:
        cache["_errores"] = errores[:50]

    (salida / "estado.json").write_text(json.dumps(estado, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (salida / "cache.json").write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Comprobar si hubo cambios reales respecto al estado.json previo
    if prev_estado_path is not None and pedidas_ok == 0:
        try:
            prev_estado = json.loads(prev_estado_path.read_text(encoding="utf-8"))
            if _estado_sin_generado(estado) == _estado_sin_generado(prev_estado):
                marca_sin_cambios.write_text("sin cambios\n", encoding="utf-8")
        except (ValueError, OSError):
            pass

    print(
        f"{len(resultado)} concejos, {sum(1 for r in resultado if r['tiempo'] and r['tiempo'].get('dias'))} con diaria, "
        f"{sum(1 for r in resultado if r['tiempo'] and r['tiempo'].get('horas'))} con horaria, {len(errores)} avisos; "
        f"pedidas {len(pedir_horaria)} horarias y {len(pedir_diaria)} diarias; refrescos ok: {pedidas_ok}"
    )
    if errores:
        for e in errores[:10]:
            print(f"AVISO: {e}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
