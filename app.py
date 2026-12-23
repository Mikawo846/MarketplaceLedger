"""Local-only HTTP entry point."""
import argparse
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
from urllib.parse import parse_qs, urlsplit

from ledger import ROOT, Invalid, add, connect, initialize, report

STATIC = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
          "/style.css": ("style.css", "text/css")}


class LocalServer(ThreadingHTTPServer):
    # Windows may silently share an occupied port if SO_REUSEADDR is set.
    allow_reuse_address = False


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, result, mime="application/json"):
        body = result if isinstance(result, bytes) else json.dumps(result).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(body)

    def valid_host(self):
        return self.headers.get("Host") in {f"{host}:{self.server.server_port}"
                                            for host in ("127.0.0.1", "localhost")}

    def do_GET(self):
        if not self.valid_host():
            return self.reply(403, {})
        url = urlsplit(self.path)
        if url.path in STATIC:
            file, mime = STATIC[url.path]
            return self.reply(200, (ROOT / file).read_bytes(), mime)
        if url.path != "/api/report":
            return self.reply(404, {})
        params = parse_qs(url.query)
        try:
            with closing(connect(self.server.database)) as db:
                data = report(db, params.get("start", [""])[0], params.get("end", [""])[0])
            self.reply(200, data)
        except Invalid as exc:
            self.reply(400, {"error": str(exc)})
        except sqlite3.Error:
            self.reply(503, {"error": "Не удалось прочитать базу данных."})

    def do_POST(self):
        if self.path != "/api/movements":
            return self.reply(404, {})
        origin = self.headers.get("Origin")
        if not self.valid_host() or (origin and origin != "http://" + self.headers["Host"]):
            return self.reply(403, {})
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                return self.reply(413, {})
            data = json.loads(self.rfile.read(size))
            with closing(connect(self.server.database)) as db:
                key = add(db, data)
            self.reply(201, {"id": key})
        except Invalid as exc:
            self.reply(400, {"error": str(exc)})
        except (ValueError, RecursionError):
            self.reply(400, {"error": "Некорректный запрос."})
        except sqlite3.Error:
            self.reply(503, {"error": "Запись не удалась. Проверьте доступ к базе."})


def main():
    parser = argparse.ArgumentParser(description="MarketplaceLedger")
    parser.add_argument("--db", type=Path, default=ROOT / "ledger.sqlite3")
    parser.add_argument("--port", type=int, default=18765)
    args = parser.parse_args()
    with closing(connect(args.db)) as db:
        initialize(db)
    with LocalServer(("127.0.0.1", args.port), Handler) as server:
        server.database = args.db
        print(f"MarketplaceLedger  http://127.0.0.1:{server.server_port}  (Ctrl+C)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
