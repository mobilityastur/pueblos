import gzip
import io
import json
import sys
import tarfile
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))

import actualizar  # noqa: E402
import region  # noqa: E402
import validar_datos  # noqa: E402


def _hacer_tar_cap(xmls):
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for nombre, xml in xmls:
            raw = xml.encode("utf-8")
            info = tarfile.TarInfo(name=nombre)
            info.size = len(raw)
            tar.addfile(info, io.BytesIO(raw))
    return buf.getvalue()


class TestActualizar(unittest.TestCase):
    def test_normalizar_y_claves(self):
        self.assertEqual(actualizar.normalizar("Las Regueras"), "regueras")
        self.assertEqual(actualizar.normalizar("Regueras, Las"), "regueras")
        self.assertEqual(actualizar.normalizar("Peñamellera Alta"), "penamellera alta")
        self.assertEqual(actualizar.claves_nombre("Gijón/Xixón"), {"gijon", "xixon"})

    def test_coordenadas_y_numeros(self):
        self.assertAlmostEqual(actualizar.parsear_coordenada(43.36), 43.36)
        self.assertAlmostEqual(actualizar.parsear_coordenada("433600N"), 43.6)
        self.assertAlmostEqual(actualizar.parsear_coordenada("055000W"), -5.8333333, places=5)
        self.assertAlmostEqual(actualizar.parsear_coordenada("43° 30' 0\" N"), 43.5)
        self.assertEqual(actualizar.numero("Ip"), 0.0)
        self.assertEqual(actualizar.numero("12,5"), 12.5)
        self.assertIsNone(actualizar.numero(""))
        self.assertEqual(actualizar.limpiar_num(12.0), 12)
        self.assertEqual(actualizar.limpiar_num(12.4), 12.4)

    def test_parsear_prediccion_y_horaria(self):
        diaria = [{
            "elaborado": "2026-12-16T11:03:08",
            "prediccion": {
                "dia": [
                    {
                        "fecha": "2026-12-15T00:00:00",
                        "temperatura": {"maxima": 10, "minima": 4},
                        "estadoCielo": [{"periodo": "00-24", "value": "16", "descripcion": "Cubierto"}],
                        "probPrecipitacion": [{"value": "80"}],
                    },
                    {
                        "fecha": "2026-12-16T00:00:00",
                        "temperatura": {"maxima": 12, "minima": 5},
                        "estadoCielo": [
                            {"periodo": "00-24", "value": "26", "descripcion": "Cubierto con lluvia"},
                            {"periodo": "12-18", "value": "26", "descripcion": "Cubierto con lluvia"},
                        ],
                        "probPrecipitacion": [{"value": "95"}],
                    },
                ]
            },
        }]
        pred = actualizar.parsear_prediccion(diaria, hoy_madrid="2026-12-16")
        self.assertIsNotNone(pred)
        self.assertEqual(len(pred["dias"]), 1)
        self.assertEqual(pred["dias"][0]["fecha"], "2026-12-16")
        self.assertEqual(pred["dias"][0]["lluvia"], 95.0)

        horaria = [{
            "prediccion": {
                "dia": [{
                    "fecha": "2026-12-16T00:00:00",
                    "temperatura": [{"periodo": "13", "value": "11"}, {"periodo": "14", "value": "12"}],
                    "estadoCielo": [
                        {"periodo": "13", "value": "16", "descripcion": "Cubierto"},
                        {"periodo": "14", "value": "46", "descripcion": "Cubierto con lluvia escasa"},
                    ],
                    "precipitacion": [{"periodo": "13", "value": "0"}, {"periodo": "14", "value": "Ip"}],
                    "probPrecipitacion": [{"periodo": "1218", "value": "70"}],
                }]
            }
        }]
        hs = actualizar.parsear_horaria(horaria, "2026-12-16T13")
        self.assertEqual(len(hs), 2)
        self.assertEqual(hs[0]["h"], "2026-12-16T13")
        self.assertEqual(hs[1]["mm"], 0.0)
        self.assertEqual(hs[1]["p"], 70.0)

        compacto = actualizar.compactar_tiempo({
            "elaborado": pred["elaborado"],
            "dias": pred["dias"],
            "horas": hs,
        })
        self.assertNotIn("cielos", compacto["dias"][0])
        self.assertNotIn("d", compacto["horas"][0])
        self.assertNotIn("mm", compacto["horas"][0])
        self.assertEqual(compacto["horas"][0]["t"], 11)

    def test_pipeline_offline_y_sin_cambios(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            prev_dir = tmp_path / "previo"
            out_dir = tmp_path / "out"
            prev_dir.mkdir()
            cache_ejemplo = {
                "_codigos": {"Oviedo": "33044"},
                "_coords": {"33044": [43.3623, -5.8437]},
                "_fuentes": {},
                "33044": {
                    "tiempo": {
                        "elaborado": "2026-12-16T10:00:00",
                        "dias": [{"fecha": "2099-01-01", "max": 12, "min": 5, "cielo": "Cubierto", "codigoCielo": "16", "cielos": {"00-24": {"c": "16", "d": "Cubierto"}}, "lluvia": 40.0}],
                    },
                    "diaria_ts": "2026-12-16T12:00:00+00:00",
                    "horas": [{"h": "2099-01-01T14", "t": 11.0, "c": "16", "d": "Cubierto", "p": 40.0, "mm": 0.0}],
                    "horas_ts": "2026-12-16T12:00:00+00:00",
                },
            }
            (prev_dir / "cache.json").write_text(json.dumps(cache_ejemplo), encoding="utf-8")
            with mock.patch.dict("os.environ", {"AEMET_API_KEY": ""}, clear=False):
                rc = actualizar.main(["--salida", str(out_dir), "--previo", str(prev_dir)])
            self.assertEqual(rc, 0)
            estado = json.loads((out_dir / "estado.json").read_text(encoding="utf-8"))
            self.assertEqual(len(estado["concejos"]), 78)
            self.assertNotIn("errores", estado)
            ov = next(c for c in estado["concejos"] if c["codigo"] == "33044")
            self.assertNotIn("lat", ov)
            self.assertNotIn("webcams", ov)
            self.assertEqual(ov["tiempo"]["horas"][0], {"h": "2099-01-01T14", "t": 11, "c": "16", "p": 40})
            self.assertFalse((out_dir / ".sin_cambios").exists())

            # Segunda ejecución sin cambios con previo/estado.json -> crea .sin_cambios
            (prev_dir / "estado.json").write_text((out_dir / "estado.json").read_text(encoding="utf-8"), encoding="utf-8")
            (prev_dir / "cache.json").write_text((out_dir / "cache.json").read_text(encoding="utf-8"), encoding="utf-8")
            with mock.patch.dict("os.environ", {"AEMET_API_KEY": ""}, clear=False):
                rc2 = actualizar.main(["--salida", str(out_dir), "--previo", str(prev_dir), "--solo-si-cambia"])
            self.assertEqual(rc2, 0)
            self.assertTrue((out_dir / ".sin_cambios").exists())


class TestRegion(unittest.TestCase):
    def test_parsear_texto_y_rollover_y_caducado(self):
        txt_nov = (
            "PREDICCIÓN GENERAL PARA EL PRINCIPADO DE ASTURIAS\n"
            "DÍA 27 DE NOVIEMBRE DE 2026 A LAS 14:13\n"
            "PREDICCIÓN VÁLIDA PARA EL VIERNES 27\n"
            "A.- FENÓMENOS SIGNIFICATIVOS\nNo se esperan.\n"
            "B.- PREDICCIÓN\nBoletín viejo de noviembre.\n"
            "C.- TEMPERATURAS\nSin cambios."
        ).encode("iso-8859-15")
        p_nov = region.parsear_texto(txt_nov)
        self.assertEqual(p_nov["fecha"], "2026-11-27")
        self.assertEqual(p_nov["elaborado"], "2026-11-27T14:13")

        # Cambio de año (31 dic -> válido para 1 enero)
        txt_ene = (
            "DÍA 31 DE DICIEMBRE DE 2026 A LAS 13:00\n"
            "VÁLIDA PARA EL JUEVES 1 DE ENERO\n"
            "A.- FENÓMENOS SIGNIFICATIVOS\nRachas fuertes.\n"
            "B.- PREDICCIÓN\nAño nuevo ventoso.\n"
        ).encode("iso-8859-15")
        p_ene = region.parsear_texto(txt_ene)
        self.assertEqual(p_ene["fecha"], "2027-01-01")

        # Sin mes explícito a fin de año (31 dic -> válido para 1)
        txt_ene2 = (
            "DÍA 31 DE DICIEMBRE DE 2026 A LAS 13:00\n"
            "VÁLIDA PARA EL JUEVES 1\n"
            "A.- FENÓMENOS SIGNIFICATIVOS\nNo se esperan.\n"
            "B.- PREDICCIÓN\nNuboso.\n"
        ).encode("iso-8859-15")
        self.assertEqual(region.parsear_texto(txt_ene2)["fecha"], "2027-01-01")

    def test_obtener_region_conserva_manana_de_ayer_si_hoy_caducado(self):
        ahora = datetime(2026, 12, 16, 13, 0, tzinfo=timezone.utc)
        cache_prev = {
            "texto_hoy": {
                "ts": "2026-12-16T12:15:00+00:00",
                "datos": {"dia": 27, "elaborado": "2026-11-27T14:13", "fenomenos": "No se esperan.", "prediccion": "Viejo"},
            },
            "texto_manana": {
                "ts": "2026-12-16T12:45:00+00:00",
                "datos": {"dia": 16, "elaborado": "2026-12-15T18:00", "fenomenos": "Lluvia.", "prediccion": "Válido hoy"},
            },
        }
        reg, cache_nueva, _ = region.obtener_region("", cache_prev, ahora, lambda: None, [])
        self.assertIn("hoy", reg["texto"])
        self.assertEqual(reg["texto"]["hoy"]["prediccion"], "Válido hoy")
        self.assertIn("2026-12-16", cache_nueva["textos_por_fecha"])
        self.assertNotIn("2026-11-27", cache_nueva["textos_por_fecha"])

    def test_parsear_avisos_cap(self):
        xml_activo = """<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <sent>2026-12-16T10:00:00+01:00</sent>
          <msgType>Alert</msgType>
          <info>
            <language>es-ES</language>
            <eventCode><valueName>AEMET</valueName><value>VTO;Vientos</value></eventCode>
            <onset>2026-12-16T18:00:00+01:00</onset>
            <expires>2026-12-16T23:59:59+01:00</expires>
            <description>Rachas 90 km/h</description>
            <parameter><valueName>AEMET-Meteoalerta nivel</valueName><value>amarillo</value></parameter>
            <parameter><valueName>AEMET-Meteoalerta probabilidad</valueName><value>40%-70%</value></parameter>
            <area><areaDesc>Cordillera y Picos de Europa</areaDesc><geocode><valueName>AEMET</valueName><value>6301</value></geocode></area>
          </info>
        </alert>"""
        xml_cancel = """<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <sent>2026-12-16T11:00:00+01:00</sent>
          <msgType>Cancel</msgType>
          <info>
            <language>es-ES</language>
            <eventCode><valueName>AEMET</valueName><value>COS;Costeros</value></eventCode>
            <onset>2026-12-16T18:00:00+01:00</onset>
            <expires>2026-12-16T23:59:59+01:00</expires>
            <parameter><valueName>AEMET-Meteoalerta nivel</valueName><value>amarillo</value></parameter>
            <area><areaDesc>Costa - Litoral occidental</areaDesc><geocode><valueName>AEMET</valueName><value>6302</value></geocode></area>
          </info>
        </alert>"""
        tar_bytes = _hacer_tar_cap([("a1.xml", xml_activo), ("a2.xml", xml_cancel)])
        ahora = datetime(2026, 12, 16, 13, 0, tzinfo=timezone.utc)
        avisos = region.parsear_avisos(tar_bytes, ahora)
        self.assertEqual(len(avisos), 1)
        self.assertEqual(avisos[0]["codigo"], "VTO")
        self.assertEqual(avisos[0]["fenomeno"], "Vientos")


if __name__ == "__main__":
    unittest.main()
