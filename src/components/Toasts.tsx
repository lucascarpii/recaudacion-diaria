import { useSyncExternalStore } from 'react'
import { Toaster } from 'sileo'

const suscribir = (aviso: () => void) => {
  const o = new MutationObserver(aviso)
  o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] })
  return () => o.disconnect()
}
const tema = () => (document.documentElement.dataset.tema === 'oscuro' ? 'dark' : 'light')

/** Los avisos pasajeros, con el mismo Sileo que Facturas Check; siguen el tema de la app. */
export function Toasts() {
  const theme = useSyncExternalStore(suscribir, tema)
  return <Toaster position="top-right" theme={theme} offset={{ top: 30, right: 20 }} />
}
