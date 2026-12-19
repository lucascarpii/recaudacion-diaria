import type { Aviso } from '../lib/armar'

const TONO = { error: 'text-error', warning: 'text-revisar', neutral: 'font-normal text-muted' }

export const Avisos = ({ avisos }: { avisos: Aviso[] }) => (
  <ul className="flex flex-col gap-1 text-xs">
    {avisos.map((a) => (
      <li key={a.texto} className={TONO[a.tono]}>
        {a.texto}
      </li>
    ))}
  </ul>
)
