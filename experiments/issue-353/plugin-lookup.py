"""Reproduce the Gradle marker failure with a local, unavailable first repository."""

from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread


class Repository(BaseHTTPRequestHandler):
    def lookup(self):
        if self.path.startswith('/org/jetbrains/'):
            self.send_error(503)
        else:
            self.send_error(404)

    do_GET = do_HEAD = lookup


with HTTPServer(('127.0.0.1', 0), Repository) as server, TemporaryDirectory() as work:
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        # Keep the actual plugin resolution policy. Substitute only Google's URL.
        settings = Path('packages/ui-kotlin/settings.gradle.kts').read_text()
        settings = settings.split('dependencyResolutionManagement')[0]
        mirror = f'maven {{ url = uri("http://127.0.0.1:{server.server_port}");'
        settings = settings.replace('google()', mirror + ' }').replace('google {', mirror)
        Path(work, 'settings.gradle.kts').write_text(settings)
        Path(work, 'build.gradle.kts').write_text(
            'plugins { kotlin("multiplatform") version "2.4.21" apply false }\n'
        )
        subprocess.run([
            str(Path('kotlin/gradlew').resolve()), '--no-daemon', '--max-workers=1',
            '-Dorg.gradle.jvmargs=-Xmx320m -XX:MaxMetaspaceSize=256m',
            '--info', 'help',
        ], cwd=work, check=True)
    finally:
        server.shutdown()
