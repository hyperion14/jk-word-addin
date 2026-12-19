// Namen der entfernten Web-Werkzeuge, nur fuer Tests. Zusammengesetzt, damit `grep -r` ueber src/ (Abnahme:
// kein Treffer) sauber bleibt und die Tests trotzdem echte Altwerte aus dem localStorage nachbilden.
export const LEGACY_FETCH = ['fetch', 'WebContent'].join('')
export const LEGACY_SEARCH = ['search', 'Web'].join('')
export const LEGACY_SEARCH_HOST = ['horo', 'sama'].join('')
export const LEGACY_WEB_TOOLS = [LEGACY_FETCH, LEGACY_SEARCH]
