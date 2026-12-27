"""Serve the packaged editor from a ZIP or an extracted folder."""
import sys
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from zipfile import ZipFile, is_zipfile

source = Path(sys.argv[0]).resolve()
if is_zipfile(source):
    with ZipFile(source) as archive:
        editor = archive.read('Genesis.html')
else:
    editor = source.with_name('Genesis.html').read_bytes()


class Editor(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/':
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(editor)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(editor)


with ThreadingHTTPServer(('127.0.0.1', 0), Editor) as server:
    url = f'http://127.0.0.1:{server.server_port}/'
    print(url, flush=True)
    if '--no-browser' not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
