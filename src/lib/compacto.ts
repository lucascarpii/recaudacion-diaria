const CLAVE = "recaudacion.compacto";

/** Si en este navegador se eligio la vista compacta (menos aire alrededor de la planilla). */
export function leerCompacto(): boolean {
  try {
    return localStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}

export function aplicarCompacto(c: boolean) {
  if (c) document.documentElement.dataset.compacto = "";
  else delete document.documentElement.dataset.compacto;
}

export function guardarCompacto(c: boolean) {
  try {
    localStorage.setItem(CLAVE, c ? "1" : "0");
  } catch {
    // Sin almacenamiento vale solo hasta cerrar.
  }
}
