import { Selector } from './Selector'

type Props = {
  valor: string | null
  categorias: string[]
  etiqueta: string
  onElegir: (c: string) => void
}

const NUEVA = '\u0000nueva'

export function SelectorCategoria({ valor, categorias, etiqueta, onElegir }: Props) {
  const todas = valor && !categorias.includes(valor) ? [valor, ...categorias] : categorias
  return (
    <Selector
      etiqueta={etiqueta}
      valor={valor ?? ''}
      vacio="Elegí una categoría"
      opciones={[...todas.map((c) => ({ valor: c, texto: c })), { valor: NUEVA, texto: 'Nueva categoría…' }]}
      onElegir={(c) => {
        if (c !== NUEVA) return onElegir(c)
        const n = window.prompt('Nombre de la categoría nueva')?.trim()
        if (n) onElegir(n)
      }}
      className={`w-52 text-xs ${valor ? '' : 'border-error text-error'}`}
    />
  )
}
