from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class AtlasTestServer(ThreadingHTTPServer):
    # Parallel browser workers open several asset connections at navigation.
    request_queue_size = 64


if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory="dist")
    with AtlasTestServer(("127.0.0.1", 8042), handler) as server:
        server.serve_forever()
