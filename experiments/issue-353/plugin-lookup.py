"""Simulate Google Maven failure, a Central outage or a missing marker POM."""

from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread


class Repository(BaseHTTPRequestHandler):
    def lookup(self):
        if self.path.startswith('/org/jetbrains/'):
            self.server.failures += 1
            self.send_error(503)
        else:
            self.send_error(404)

    do_GET = do_HEAD = lookup


with HTTPServer(('127.0.0.1', 0), Repository) as server, TemporaryDirectory() as work:
    server.failures = 0
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        # Keep the actual plugin resolution policy. Substitute only Google's URL.
        settings = Path('packages/ui-kotlin/settings.gradle.kts').read_text()
        settings = settings.split('dependencyResolutionManagement')[0]
        mirror = f'maven {{ url = uri("http://127.0.0.1:{server.server_port}");'
        settings = settings.replace('google()', mirror + ' }').replace('google {', mirror)
        # With --central, the default Central endpoint also returns 503.
        # Apply the fault after init scripts so the alternate stays reachable.
        central = '--central' in sys.argv
        if '--marker' in sys.argv:
            settings += """
gradle.settingsEvaluated {
    pluginManagement.repositories.withType<MavenArtifactRepository>().all {
        content { excludeGroup("org.jetbrains.kotlin.multiplatform") }
    }
}
"""
        if central:
            settings += """
gradle.settingsEvaluated {
    pluginManagement.repositories.withType<MavenArtifactRepository>().all {
        if (url.host == "repo.maven.apache.org") {
            setUrl("http://127.0.0.1:PORT/")
        }
    }
}
""".replace('PORT', str(server.server_port))
        Path(work, 'settings.gradle.kts').write_text(settings)
        Path(work, 'build.gradle.kts').write_text(
            'plugins { kotlin("multiplatform") version "2.4.21" apply false }\n'
        )
        Path(work, 'gradlew').symlink_to(Path('kotlin/gradlew').resolve())
        subprocess.run([
            'bash', str(Path('kotlin/scripts/gradle-check.sh').resolve()), '--max-workers=1',
            '-Dorg.gradle.jvmargs=-Xmx288m -XX:MaxMetaspaceSize=224m -XX:ActiveProcessorCount=2 -XX:+UseSerialGC',
            '--info', 'help',
        ], cwd=work, check=True)
        if bool(server.failures) != central:
            raise RuntimeError('Unexpected JetBrains requests to the failing repository')
    finally:
        server.shutdown()
