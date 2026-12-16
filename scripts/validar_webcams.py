#!/usr/bin/env python3
"""Comprueba que los enlaces de data/webcams.json respondan correctamente."""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
UA = "mobilityastur-pueblos-checker/1.0 (+https://github.com/mobilityastur/pueblos)"


def comprobar_url(url, timeout=15):
    """Devuelve (ok, codigo_o_error, url_final)."""
    for metodo in ("HEAD", "GET"):
        req = urllib.request.Request(url, method=metodo, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                final = r.geturl()
                parsed_orig = urllib.parse.urlparse(url)
                parsed_fin = urllib.parse.urlparse(final)
                # Redirección sospechosa a portada genérica cuando la URL era profunda
                if parsed_orig.path.count("/") > 2 and parsed_fin.path in ("", "/"):
                    return False, f"redirección a portada ({final})", final
                return r.status < 400, str(r.status), final
        except urllib.error.HTTPError as e:
            if metodo == "HEAD" and e.code in (403, 405, 501):
                continue
            return False, f"HTTP {e.code}", url
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            return False, str(e), url
    return False, "sin respuesta", url


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--pausa", type=float, default=0.4)
    ap.add_argument("--timeout", type=int, default=15)
    ap.add_argument("--estricto", action="store_true", help="falla ante cualquier enlace roto")
    args = ap.parse_args(argv)

    webcams = json.loads((RAIZ / "data" / "webcams.json").read_text(encoding="utf-8"))
    filas = []
    fallos = []
    total = 0

    for concejo, cams in webcams.items():
        for w in cams:
            total += 1
            ok, detalle, final = comprobar_url(w["url"], timeout=args.timeout)
            filas.append((concejo, w["nombre"], w["url"], ok, detalle))
            if not ok:
                fallos.append((concejo, w["nombre"], w["url"], detalle))
            time.sleep(args.pausa)

    lineas = [
        f"## Revisión de webcams ({total - len(fallos)}/{total} válidas)",
        "",
        "| Concejo | Webcam | Estado | URL |",
        "| --- | --- | --- | --- |",
    ]
    if fallos:
        for concejo, nombre, url, detalle in fallos:
            lineas.append(f"| {concejo} | {nombre} | ❌ {detalle} | {url} |")
    else:
        lineas.append("| — | Todas las cámaras respondieron correctamente | ✅ OK | — |")

    informe = "\n".join(lineas) + "\n"
    print(informe)

    resumen = os.environ.get("GITHUB_STEP_SUMMARY")
    if resumen:
        with open(resumen, "a", encoding="utf-8") as fh:
            fh.write(informe)

    if args.estricto:
        return 1 if fallos else 0
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
