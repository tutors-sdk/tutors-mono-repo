import { createViteConfig } from '@tutors/app-config/vite';
import type { Plugin } from 'vite';

/**
 * Headers for the code run-time (docs/guides/WASM-RUNTIME.md) in dev and preview; netlify.toml
 * carries the same rules for production.
 *
 * The run-time is framed with `sandbox="allow-scripts"`, so it lives on an opaque origin and
 * every request it makes for its own assets is cross-origin, hence the allow-origin header.
 * The policy is the frame's own: inside it `'self'` matches nothing, and running student code
 * is the purpose, so it permits eval and WebAssembly in a document with no cookies, no
 * storage and no way back into the reader.
 *
 * Hooked onto the HTTP server rather than added as a middleware, because Vite serves
 * `static/` from a middleware of its own that runs ahead of every plugin's.
 */
function runtimeAssetHeaders(): Plugin {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': [
      "default-src 'none'",
      "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data: https: http://localhost:* http://127.0.0.1:*",
      'worker-src blob:',
      'connect-src blob: data: https: http://localhost:* http://127.0.0.1:*',
      "style-src 'unsafe-inline'",
      'img-src data: blob:'
    ].join('; ')
  };

  type Request = { url?: string };
  type Response = { setHeader: (key: string, value: string) => void };
  type Server = { httpServer: { prependListener: (event: 'request', listener: (request: Request, response: Response) => void) => void } | null };

  const apply = (request: Request, response: Response) => {
    if (!request.url?.startsWith('/runtimes/')) return;
    Object.entries(headers).forEach(([key, value]) => response.setHeader(key, value));
  };
  const listen = (server: Server) => server.httpServer?.prependListener('request', apply);

  return {
    name: 'tutors-runtime-asset-headers',
    configureServer(server) {
      listen(server as unknown as Server);
    },
    configurePreviewServer(server) {
      listen(server as unknown as Server);
    }
  };
}

export default createViteConfig(import.meta.url, {
  // The PDF viewer loads lazily; discovering these later reloads other open pages during UI tests.
  // They belong to @tutors/ui-components, so they are named through it: bare specifiers do not
  // resolve from this app under pnpm, and Vite skips an include it cannot resolve.
  optimizeDeps: { include: ['@tutors/ui-components > file-saver', '@tutors/ui-components > pdfjs-dist'] },
  plugins: [runtimeAssetHeaders()]
});
