from pathlib import Path
from wsgiref.simple_server import make_server
from gateway import endpoint

PUBLIC = Path(__file__).resolve().parent / 'public'
TYPES = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript'}
PAGES = {'/', '/analytics', '/receipts', '/sales', '/stock', '/finance'}

def application(env, respond):
    path = env['PATH_INFO']
    if path in ('/api/report', '/api/sales', '/api/receipts'):
        return endpoint(path)(env, respond)
    target = PUBLIC / ('index.html' if path in PAGES else path[1:])
    if target.resolve().parent != PUBLIC or target.suffix not in TYPES or not target.is_file():
        respond('404 Not Found', [])
        return [b'Not found']
    respond('200 OK', [('Content-Type', TYPES[target.suffix] + '; charset=utf-8')])
    return [target.read_bytes()]

if __name__ == '__main__':
    import sys
    import webbrowser

    with make_server('127.0.0.1', 8765, application) as server:
        print('EXPIM http://127.0.0.1:8765', flush=True)
        if '--open' in sys.argv:
            webbrowser.open('http://127.0.0.1:8765')
        server.serve_forever()
