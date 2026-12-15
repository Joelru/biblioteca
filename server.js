const http = require("http");
const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");

const BASE_DIR = __dirname;
const DATA_DIR = path.join(BASE_DIR, "data");
const DATA_FILE = path.join(DATA_DIR, "biblioteca.json");
const BASE_PORT = Number(process.env.BIBLIOTECA_PORT || 8765);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ books: [] }, null, 2), "utf8");
  }
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (req.method === "GET" && urlPath === "/api/health") {
    return sendJson(res, 200, { ok: true, runtime: "node" });
  }

  if (req.method === "GET" && urlPath === "/api/data") {
    ensureDataFile();
    try {
      const content = fs.readFileSync(DATA_FILE, "utf8");
      return sendJson(res, 200, JSON.parse(content));
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && urlPath === "/api/data") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(body);
        if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.books)) {
          return sendJson(res, 400, { ok: false, error: "Formato inválido" });
        }
        ensureDataFile();
        const tmpFile = `${DATA_FILE}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(parsed, null, 2), "utf8");
        fs.renameSync(tmpFile, DATA_FILE);
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    });
    return;
  }

  const safePath = path.normalize(urlPath === "/" ? "/index.html" : urlPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(BASE_DIR, safePath);

  if (!filePath.startsWith(BASE_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("No encontrado");
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  fs.createReadStream(filePath).pipe(res);
});

ensureDataFile();
server.listen(BASE_PORT, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${BASE_PORT}`;
  console.log("==========================================");
  console.log("  Mi Biblioteca Personal esta activa");
  console.log(`  Abre en tu navegador: ${url}`);
  console.log("  Tus libros se guardan en: data/biblioteca.json");
  console.log("  Cierra esta ventana cuando termines.");
  console.log("==========================================");
  if (!process.argv.includes("--no-browser")) {
    exec(`start "" "${url}"`);
  }
});
