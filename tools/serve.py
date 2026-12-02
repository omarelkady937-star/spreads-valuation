"""Serve the app locally without browser caching (for development): python tools/serve.py [port]"""
import functools, http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
handler = functools.partial(NoCache, directory=root)
print(f'Serving {root} at http://127.0.0.1:{port}/', flush=True)
http.server.ThreadingHTTPServer(('127.0.0.1', port), handler).serve_forever()
