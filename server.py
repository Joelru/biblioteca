import http.server
import json
import os
import socketserver
import sys
import webbrowser
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
DATA_FILE = os.path.join(DATA_DIR, "biblioteca.json")
PORT = int(os.environ.get("BIBLIOTECA_PORT", "8765"))


def ensure_data_file():
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(DATA_FILE):
        with open(DATA_FILE, "w", encoding="utf-8") as f:
            json.dump({"books": []}, f, ensure_ascii=False, indent=2)


class BibliotecaHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/health":
            self._send_json(200, {"ok": True, "runtime": "python"})
            return

        if parsed.path == "/api/data":
            ensure_data_file()
            try:
                with open(DATA_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                self._send_json(200, data)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/api/data":
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length).decode("utf-8")
            payload = json.loads(raw)
            if not isinstance(payload, dict) or "books" not in payload:
                self._send_json(400, {"ok": False, "error": "Formato inválido"})
                return

            ensure_data_file()
            tmp_file = DATA_FILE + ".tmp"
            with open(tmp_file, "w", encoding="utf-8") as f:
                json.dump(payload, f, ensure_ascii=False, indent=2)
            os.replace(tmp_file, DATA_FILE)
            self._send_json(200, {"ok": True})
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})

    def log_message(self, format, *args):
        # Mantener consola limpia
        pass


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def main():
    ensure_data_file()
    port = PORT
    httpd = None
    for candidate in range(PORT, PORT + 20):
        try:
            httpd = ReusableTCPServer(("127.0.0.1", candidate), BibliotecaHandler)
            port = candidate
            break
        except OSError:
            continue

    if httpd is None:
        print("No se pudo abrir un puerto local.")
        sys.exit(1)

    url = f"http://127.0.0.1:{port}"
    print("==========================================")
    print("  Mi Biblioteca Personal esta activa")
    print(f"  Abre en tu navegador: {url}")
    print("  Tus libros se guardan en: data/biblioteca.json")
    print("  Cierra esta ventana cuando termines.")
    print("==========================================")

    if "--no-browser" not in sys.argv:
        webbrowser.open(url)

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nCerrando servidor...")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
