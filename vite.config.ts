import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Le prohibe al navegador abrir cualquier conexion desde la pagina publicada
 * (connect-src 'none'). No es una promesa del codigo: aunque una dependencia
 * intentara mandar los extractos a algun lado, el navegador lo bloquea.
 * Solo va en el build: en desarrollo Vite necesita su websocket.
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ')

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'csp',
      apply: 'build',
      transformIndexHtml: () => [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
          injectTo: 'head-prepend',
        },
      ],
    },
  ],
  // Rutas relativas: funciona igual en la raiz de un dominio que en GitHub Pages.
  base: './',
})
