export const VERSION_APP = "15";
export const TZ = "Europe/Madrid";
export const REFRESCO_MS = 15 * 60 * 1000;
export const LOCAL = location.hostname === "localhost" || location.hostname === "127.0.0.1";
export const URL_DATOS = LOCAL
  ? "data/estado.json"
  : "https://raw.githubusercontent.com/mobilityastur/pueblos/datos/estado.json";

export const URL_MAPA = `data/mapa.json?v=${VERSION_APP}`;
export const URL_ZONAS = `data/zonas.json?v=${VERSION_APP}`;
export const URL_CONCEJOS = `data/concejos.json?v=${VERSION_APP}`;
export const URL_WEBCAMS = `data/webcams.json?v=${VERSION_APP}`;
export const URL_NOMBRES_AST = `data/nombres_ast.json?v=${VERSION_APP}`;

// 5 conceyos de referencia pa amosar temperatura na vista xeneral móvil
export const REF_MOVIL = ["33044", "33024", "33004", "33036", "33011"];
