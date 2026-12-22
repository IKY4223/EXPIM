"""Smoke checks for optional Vercel integrations, without network access."""
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from app import application, PAGES

ROOT = Path(__file__).resolve().parents[1]


class VercelTest(unittest.TestCase):
    def test_routes_work_without_tracking_locally(self):
        config = json.loads((ROOT / "vercel.json").read_text(encoding="utf8"))
        self.assertEqual(PAGES, {"/"} | {rule["source"] for rule in config["rewrites"]})
        for path in PAGES:
            def respond(status, headers):
                self.assertEqual(status, "200 OK")
            html = b"".join(application({"PATH_INFO": path}, respond))
            self.assertIn(b"EXPIM", html)
            self.assertNotIn(b"/_vercel/", html)

    @unittest.skipUnless(shutil.which("node"), "Optional Node.js build")
    def test_build_switches(self):
        with tempfile.TemporaryDirectory() as tmp:
            shutil.copytree(ROOT / "public", Path(tmp) / "public")
            for analytics, speed in [(1, 1), (0, 1), (1, 0), (0, 0)]:
                env = dict(os.environ, EXPIM_WEB_ANALYTICS=str(analytics),
                           EXPIM_SPEED_INSIGHTS=str(speed), DATABASE_URL="private-db-placeholder")
                subprocess.run(["node", str(ROOT / "build-vercel.mjs")], cwd=tmp, env=env, check=True)
                html = (Path(tmp) / "dist/index.html").read_text(encoding="utf8")
                self.assertEqual(html.count("/_vercel/insights/script.js"), analytics)
                self.assertEqual(html.count("/_vercel/speed-insights/script.js"), speed)
                self.assertNotIn("private-db-placeholder", html)

    def test_logs_exclude_form_and_query(self):
        env = {"PATH_INFO": "/api/sales", "REQUEST_METHOD": "POST",
               "QUERY_STRING": "extra=private-value", "CONTENT_TYPE": "application/json",
               "CONTENT_LENGTH": "2", "wsgi.input": io.BytesIO(b"[]")}
        headers = {}
        with patch.dict(os.environ, VERCEL="1", EXPIM_API_LOGS="1", DATABASE_URL="unused"):
            with redirect_stdout(io.StringIO()) as log:
                application(env, lambda status, h: headers.update(h))
        self.assertIn("Server-Timing", headers)
        record = json.loads(log.getvalue())
        self.assertEqual(set(record), {"event", "path", "status", "duration_ms"})
        self.assertEqual(record["status"], 400)
        self.assertEqual(record["path"], "/api/sales")
