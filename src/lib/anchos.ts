/** Anchos de columna que movio la persona, por clave de columna. Lo que no esta usa el de siempre. */
export type Anchos = Record<string, number>;

const CLAVE = "recaudacion.anchos";
export const ANCHO_MIN = 56;

export function leerAnchos(): Anchos {
  try {
    const a = JSON.parse(localStorage.getItem(CLAVE) ?? "{}");
    if (a && typeof a === "object") {
      return Object.fromEntries(
        Object.entries(a).filter(
          ([, v]) => typeof v === "number" && v >= ANCHO_MIN,
        ),
      ) as Anchos;
    }
  } catch {
    // Sin almacenamiento o roto: se usan los de siempre.
  }
  return {};
}

export function guardarAnchos(a: Anchos) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(a));
  } catch {
    // Sin almacenamiento vale solo hasta cerrar.
  }
}
