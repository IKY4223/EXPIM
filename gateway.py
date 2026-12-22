import json
import os
import traceback
from time import perf_counter
from urllib.parse import parse_qsl
from backend.core import dispatch

def endpoint(path):
    def app(env, respond):
        started = perf_counter()
        status = '200 OK'
        try:
            method = env['REQUEST_METHOD']
            if method != ('GET' if path == '/api/report' else 'POST'):
                raise ValueError('Метод недоступен')
            if os.getenv('VERCEL') and not os.getenv('DATABASE_URL'):
                raise RuntimeError('Missing DATABASE_URL')
            params = dict(parse_qsl(env.get('QUERY_STRING', '')))
            body = {}
            if method == 'POST':
                if env.get('CONTENT_TYPE','').split(';')[0] != 'application/json':
                    raise ValueError('Ожидается JSON')
                size = int(env.get('CONTENT_LENGTH') or 0)
                if not 0 < size <= 8192:
                    raise ValueError('Некорректный размер запроса')
                body = json.loads(env['wsgi.input'].read(size))
                if not isinstance(body, dict):
                    raise ValueError('Ожидается объект')
            result = dispatch(method, path, params, body)
        except ValueError as exc:
            status, result = '400 Bad Request', {'error': str(exc)}
        except Exception as exc:
            if os.getenv('VERCEL'):
                print(json.dumps({'event': 'expim.error', 'path': path, 'type': type(exc).__name__}), flush=True)
            else:
                traceback.print_exc()
            status, result = '500 Internal Server Error', {'error': 'Ошибка сервера. Проверьте подключение к базе и журнал приложения.'}
        payload = json.dumps(result, ensure_ascii=False).encode()
        duration = round((perf_counter() - started) * 1000, 2)
        if os.getenv('VERCEL') and os.getenv('EXPIM_API_LOGS') == '1':
            print(json.dumps({
                'event': 'expim.api', 'path': path, 'status': int(status[:3]), 'duration_ms': duration
            }), flush=True)
        respond(status, [('Content-Type','application/json; charset=utf-8'), ('Cache-Control','no-store'),
                         ('Server-Timing', f'app;dur={duration}')])
        return [payload]
    return app
