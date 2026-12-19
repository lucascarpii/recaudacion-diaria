import { esCobranza, esPase } from '../lib/planilla'

/** Etiqueta de Concepto2: verde suma a la recaudacion, azul es plata propia que cambia de cuenta. */
export function Categoria({ valor }: { valor: string }) {
  const tono = esCobranza(valor) ? 'tag-cobranza' : esPase(valor) ? 'tag-pase' : ''
  return <span className={`tag ${tono}`}>{valor}</span>
}
