/// <reference types="vite/client" />

/** Formule KaTeX pré-rendue au build (plugin `katex-prerender`, vite.config.ts). */
declare module '*.tex?katex' {
  const html: string;
  export default html;
}
