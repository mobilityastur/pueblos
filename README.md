# Pueblos d’Asturies

App web instalable (PWA) con la previsión del tiempo, información meteorológica regional y webcams en directo de los **78 concejos de Asturias**, con interfaz principal en asturiano y selector `AST` / `ES`.

Portada con mapa SVG interactivo de concejos coloreado por temperatura actual, máxima de hoy, estado del cielo o probabilidad de lluvia; filtros por zona y categoría de webcam; favoritos; panel de tarjetas bajo el mapa; buscador bilingüe (asturiano y castellano) y ficha tipo postal con escenas animadas y luz solar local.

## Estructura

- `index.html`, `app.css`, `sw.js`, `manifest.webmanifest`, `version.json`: interfaz PWA con soporte sin conexión mediante Service Worker.
- `js/`: módulos ES nativos sin compilación previa (`config.js`, `i18n.js`, `tiempo.js`, `escena.js`, `mapa.js`, `ficha.js`, `panel.js`, `main.js`).
- `data/concejos.json`: maestro de los 78 concejos con códigos INE/AEMET oficiales y coordenadas.
- `data/mapa.json`: siluetas SVG de los 78 concejos generadas con `scripts/mapa.mjs` a partir de `es-atlas` (IGN, CC-BY 4.0).
- `data/zonas.json`: clasificación por zona (`costa`, `interior`, `montana`).
- `data/nombres_ast.json`: toponimia tradicional/oficial en asturiano y eonaviego (los concejos sin diferencia se muestran por su nombre oficial común).
- `data/webcams.json`: webcams públicas por concejo con categorías (`playa`, `puerto`, `montana`, `poblacion`, `rio`). Se abren en su web de origen.
- `scripts/actualizar.py` y `scripts/region.py`: descargan por lotes desde AEMET OpenData la previsión municipal (diaria y horaria) y la información regional (avisos CAP, predicción en texto con caché por fecha ISO, estaciones frente a normales 1991–2020 y Picos de Europa), generando un `estado.json` compacto y `cache.json` de respaldo.
- `scripts/validar_datos.py` y `scripts/validar_webcams.py`: validación de integridad de JSON/versiones y comprobación periódica de enlaces de webcams.
- `tests/test_scripts.py`: suite de tests unitarios (`unittest`).
- `.github/workflows/`:
  - `datos.yml`: actualiza cada 30 minutos (`11,41 * * * *`) y publica en la rama `datos` solo cuando hay cambios.
  - `ci.yml`: valida datos y ejecuta tests en cada `push` y `pull_request` sobre `main`.
  - `webcams.yml`: revisa semanalmente los enlaces de `data/webcams.json`.

La clave de AEMET se configura en el secreto del repositorio `AEMET_API_KEY`.

## Cómo probarlo en local

    python3 scripts/actualizar.py --salida out
    cp out/estado.json data/estado.json
    python3 -m http.server 8000

Después, abre http://localhost:8000.

Validación y tests:

    python3 scripts/validar_datos.py
    python3 -m unittest discover -s tests -v

## Publicar una versión nueva

Al publicar cambios en la app, actualiza al mismo número la versión en:
1. `version.json`
2. `VERSION_APP` en `js/config.js`
3. `CACHE_VERSION` en `sw.js`
4. Los parámetros `?v=` de `index.html`

Puedes verificar que todo coincide ejecutando `python3 scripts/validar_datos.py`.

Fuentes: AEMET OpenData (predicción municipal, avisos CAP, observación, normales climatológicas y montaña). Límites de concejos: IGN, vía es-atlas (CC-BY 4.0).
