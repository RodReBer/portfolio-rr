// Servidor de producción (lo usa el Dockerfile).
//
// Envuelve el handler del adaptador de Node de Astro, que sirve tanto las
// páginas pre-generadas como las rutas SSR y los archivos estáticos, para
// agregar las cabeceras de seguridad a TODAS las respuestas. El middleware de
// Astro no alcanza: las páginas pre-generadas no pasan por él.
import http from "node:http";

// Que dist/server/entry.mjs no levante su propio servidor al importarlo.
process.env.ASTRO_NODE_AUTOSTART = "disabled";
const { handler } = await import("./dist/server/entry.mjs");

const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function trailingSlashRedirect(req) {
  if (req.method !== "GET" && req.method !== "HEAD") return null;
  const url = new URL(req.url ?? "/", "http://localhost");
  const { pathname } = url;
  if (pathname.endsWith("/") || pathname.startsWith("/api/") || pathname.startsWith("/_")) return null;
  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1);
  if (lastSegment.includes(".")) return null;
  return `${pathname}/${url.search}`;
}

const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? "0.0.0.0";

http
  .createServer((req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      res.setHeader(name, value);
    }
    // Una sola URL por página: `/es` y `/es/projects/capdi` respondían 200 igual
    // que con barra final. Redirigimos a la versión con barra (la canónica y la
    // del sitemap). Quedan afuera la API y los archivos con extensión.
    const target = trailingSlashRedirect(req);
    if (target) {
      res.writeHead(301, { Location: target, "Cache-Control": "public, max-age=3600" });
      res.end();
      return;
    }
    handler(req, res);
  })
  .listen(port, host, () => {
    console.log(`Servidor escuchando en http://${host}:${port}`);
  });
