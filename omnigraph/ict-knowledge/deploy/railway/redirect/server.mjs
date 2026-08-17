import http from "node:http";
import { pathToFileURL } from "node:url";

export function createRedirectServer(
  env = process.env,
) {
  const publicAppUrl = parsePublicAppUrl(env.PUBLIC_APP_URL);
  return http.createServer((request, response) => {
    const method = request.method ?? "GET";
    let requestUrl;
    try {
      requestUrl = new URL(request.url ?? "/", "http://redirect.invalid");
    } catch {
      sendText(response, 400, "400 Bad Request");
      return;
    }

    if (requestUrl.pathname === "/livez" && requestUrl.search === "") {
      if (method !== "GET" && method !== "HEAD") {
        response.writeHead(405, {
          allow: "GET, HEAD",
          "cache-control": "no-store",
        });
        response.end();
        return;
      }
      const body = JSON.stringify({ status: "ok", service: "public-link-redirect" });
      response.writeHead(200, {
        "cache-control": "no-store",
        "content-length": String(Buffer.byteLength(body)),
        "content-type": "application/json; charset=utf-8",
      });
      response.end(method === "HEAD" ? undefined : body);
      return;
    }

    if (
      (method === "GET" || method === "HEAD") &&
      requestUrl.pathname === "/" &&
      requestUrl.search === ""
    ) {
      response.writeHead(308, {
        "cache-control": "no-store",
        "content-length": "0",
        location: publicAppUrl,
      });
      response.end();
      return;
    }

    sendText(response, 404, "404 Not Found");
  });
}

function parsePublicAppUrl(value) {
  let parsed;
  try {
    parsed = new URL(value ?? "");
  } catch {
    throw new Error("PUBLIC_APP_URL must be an absolute HTTPS origin URL");
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.pathname !== "/" ||
    parsed.search !== "" ||
    parsed.hash !== ""
  ) {
    throw new Error("PUBLIC_APP_URL must be an absolute HTTPS origin URL");
  }
  return `${parsed.origin}/`;
}

function sendText(response, status, body) {
  response.writeHead(status, {
    "cache-control": "no-store",
    "content-length": String(Buffer.byteLength(body)),
    "content-type": "text/plain; charset=utf-8",
  });
  response.end(body);
}

function main() {
  const host = process.env.HOST?.trim() || "0.0.0.0";
  const port = Number(process.env.PORT ?? "8080");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer from 1 through 65535");
  }
  createRedirectServer().listen(port, host, () => {
    console.log(JSON.stringify({ event: "redirect_listening", host, port }));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
