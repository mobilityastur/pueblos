#!/usr/bin/env python3
"""Valida integridad de data/*.json, versiones y configuración de la app."""
import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ZONAS_VALIDAS = {"costa", "interior", "montana"}
CATEGORIAS_VALIDAS = {"playa", "puerto", "montana", "poblacion", "rio"}


def validar(raiz=RAIZ):
    errores = []

    def cargar_json(rel):
        p = raiz / rel
        if not p.exists():
            errores.append(f"Falta el fichero {rel}")
            return None
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except ValueError as e:
            errores.append(f"{rel}: JSON inválido ({e})")
            return None

    concejos = cargar_json("data/concejos.json")
    mapa = cargar_json("data/mapa.json")
    nombres_ast = cargar_json("data/nombres_ast.json")
    zonas = cargar_json("data/zonas.json")
    webcams = cargar_json("data/webcams.json")
    version = cargar_json("version.json")
    manifest = cargar_json("manifest.webmanifest")

    if isinstance(concejos, list):
        if len(concejos) != 78:
            errores.append(f"data/concejos.json: se esperaban 78 concejos, hay {len(concejos)}")
        nombres_concejos = {c.get("nombre") for c in concejos}
        codigos_concejos = {c.get("codigo") for c in concejos}
        if len(nombres_concejos) != len(concejos) or None in nombres_concejos:
            errores.append("data/concejos.json: nombres duplicados o vacíos")
        if len(codigos_concejos) != len(concejos) or None in codigos_concejos:
            errores.append("data/concejos.json: códigos INE duplicados o vacíos")
        for c in concejos:
            lat, lon = c.get("lat"), c.get("lon")
            if not isinstance(lat, (int, float)) or not (42.8 <= lat <= 43.7):
                errores.append(f"data/concejos.json: latitud inválida en {c.get('nombre')}: {lat}")
            if not isinstance(lon, (int, float)) or not (-7.3 <= lon <= -4.4):
                errores.append(f"data/concejos.json: longitud inválida en {c.get('nombre')}: {lon}")
    else:
        nombres_concejos = set()
        codigos_concejos = set()
        if concejos is not None:
            errores.append("data/concejos.json: debe ser una lista")

    if isinstance(mapa, dict) and isinstance(mapa.get("concejos"), list):
        codigos_mapa = {m.get("codigo") for m in mapa["concejos"]}
        if len(mapa["concejos"]) != 78:
            errores.append(f"data/mapa.json: se esperaban 78 concejos, hay {len(mapa['concejos'])}")
        if codigos_concejos and codigos_mapa != codigos_concejos:
            faltan = sorted(codigos_concejos - codigos_mapa)
            sobran = sorted(codigos_mapa - codigos_concejos)
            errores.append(f"Códigos INE distintos entre concejos.json y mapa.json (faltan={faltan}, sobran={sobran})")
    elif mapa is not None:
        errores.append("data/mapa.json: estructura inválida")

    if isinstance(nombres_ast, dict) and nombres_concejos:
        desconocidos = sorted(set(nombres_ast) - nombres_concejos)
        if desconocidos:
            errores.append(f"data/nombres_ast.json: claves desconocidas {desconocidos}")
        vacios = sorted(k for k, v in nombres_ast.items() if not isinstance(v, str) or not v.strip())
        if vacios:
            errores.append(f"data/nombres_ast.json: valores vacíos en {vacios}")

    if isinstance(zonas, dict):
        if len(zonas) != 78:
            errores.append(f"data/zonas.json: se esperaban 78 entradas, hay {len(zonas)}")
        if nombres_concejos:
            faltan = sorted(nombres_concejos - set(zonas))
            sobran = sorted(set(zonas) - nombres_concejos)
            if faltan or sobran:
                errores.append(f"data/zonas.json: claves desalineadas (faltan={faltan}, sobran={sobran})")
        invalidas = {k: v for k, v in zonas.items() if v not in ZONAS_VALIDAS}
        if invalidas:
            errores.append(f"data/zonas.json: zonas inválidas {invalidas}")

    if isinstance(webcams, dict):
        if nombres_concejos:
            desconocidos = sorted(set(webcams) - nombres_concejos)
            if desconocidos:
                errores.append(f"data/webcams.json: concejos desconocidos {desconocidos}")
        urls_vistas = {}
        for concejo, cams in webcams.items():
            if not isinstance(cams, list) or not cams:
                errores.append(f"data/webcams.json: lista vacía o inválida en {concejo}")
                continue
            for idx, w in enumerate(cams):
                nom = w.get("nombre")
                url = w.get("url")
                fuente = w.get("fuente")
                cats = w.get("categorias")
                if not isinstance(nom, str) or not nom.strip():
                    errores.append(f"data/webcams.json: nombre vacío en {concejo}[{idx}]")
                if not isinstance(url, str) or not url.startswith("https://"):
                    errores.append(f"data/webcams.json: URL inválida en {concejo}[{idx}]: {url}")
                else:
                    if url in urls_vistas:
                        errores.append(f"data/webcams.json: URL duplicada {url} ({urls_vistas[url]} y {concejo})")
                    urls_vistas[url] = concejo
                if not isinstance(fuente, str) or not fuente.strip():
                    errores.append(f"data/webcams.json: fuente vacía en {concejo}[{idx}]")
                if not isinstance(cats, list) or not cats or not set(cats).issubset(CATEGORIAS_VALIDAS):
                    errores.append(f"data/webcams.json: categorías inválidas en {concejo} ({nom}): {cats}")

    # Consistencia de versión entre version.json, js/config.js, index.html y sw.js
    ver = version.get("version") if isinstance(version, dict) else None
    if not ver:
        errores.append("version.json: falta el campo 'version'")
    else:
        checks = [
            ("js/config.js", r'VERSION_APP\s*=\s*"([^"]+)"'),
            ("sw.js", r'CACHE_VERSION\s*=\s*"([^"]+)"'),
        ]
        for rel, pat in checks:
            p = raiz / rel
            if not p.exists():
                errores.append(f"Falta {rel} para comprobar versión")
                continue
            m = re.search(pat, p.read_text(encoding="utf-8"))
            if not m:
                errores.append(f"{rel}: no se encontró patrón de versión")
            elif m.group(1) != ver:
                errores.append(f"{rel}: versión '{m.group(1)}' != version.json '{ver}'")

        idx_path = raiz / "index.html"
        if idx_path.exists():
            idx_txt = idx_path.read_text(encoding="utf-8")
            vs = re.findall(r'(?:app\.css|js/main\.js)\?v=([^"\'>\s]+)', idx_txt)
            if len(vs) < 2:
                errores.append("index.html: faltan parámetros ?v= en app.css o js/main.js")
            for found in vs:
                if found != ver:
                    errores.append(f"index.html: ?v={found} != version.json '{ver}'")
        else:
            errores.append("Falta index.html")

    if isinstance(manifest, dict):
        if not manifest.get("name") or not manifest.get("icons"):
            errores.append("manifest.webmanifest: faltan name o icons")

    return errores


def main():
    errores = validar()
    if errores:
        for e in errores:
            print(f"ERROR: {e}", file=sys.stderr)
        return 1
    webcams = json.loads((RAIZ / "data" / "webcams.json").read_text(encoding="utf-8"))
    total_cams = sum(len(v) for v in webcams.values())
    ver = json.loads((RAIZ / "version.json").read_text(encoding="utf-8"))["version"]
    print(f"OK: 78 concejos, {len(webcams)} concejos con webcam ({total_cams} cámaras), versión {ver} coherente.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
