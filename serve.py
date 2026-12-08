"""Preview server for Replit: same as `python3 -m http.server`, but tells the browser to check for a newer copy of
every file each time (Cache-Control: no-cache), so a fresh `git pull` always shows up on the iPad. Unchanged files
still come back as a quick "304 Not Modified". The published site doesn't use this (it's a static deployment)."""
import http.server
import os
import sys


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5000
    http.server.ThreadingHTTPServer(('0.0.0.0', port), NoCacheHandler).serve_forever()
