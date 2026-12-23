"""Local server for PassMatric that never lets the browser use an old copy of a file.

    python3 tools/serve.py          # then open http://localhost:8000

Plain `python3 -m http.server` lets browsers keep old CSS and JavaScript, so changes
can look like they didn't work until you force-reload.
"""
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    with http.server.ThreadingHTTPServer(('127.0.0.1', port), NoCacheHandler) as server:
        print(f'PassMatric running at http://localhost:{port}  (Ctrl+C to stop)')
        server.serve_forever()
