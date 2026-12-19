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
    <select
      aria-label={etiqueta}
      value={valor ?? ''}
      onChange={(e) => {
        if (e.target.value !== NUEVA) return onElegir(e.target.value)
        const n = window.prompt('Nombre de la categoría nueva')?.trim()
        if (n) onElegir(n)
      }}
      className={`field w-52 text-xs ${valor ? '' : 'border-error text-error'}`}
    >
      {!valor && <option value="">Elegí una categoría</option>}
      {todas.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
      <option value={NUEVA}>Nueva categoría…</option>
    </select>
  )
}
