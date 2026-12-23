"""Exercise the actual Gitleaks engine with synthetic session and source files."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def check(directory, image):
    shutil.copyfile(".gitleaks.toml", directory / ".gitleaks.toml")
    session = Path("dev/log/issues/1/pulls/2/sessions/01234567-abcd")
    (directory / session).mkdir(parents=True)
    transcript = session / "codex-01234567-abcd.jsonl"
    # Construct synthetic values at runtime so the test itself can be scanned.
    digest = hashlib.sha256(b"fixture").hexdigest()[:40]
    pin = f"embeddedSgP_fragment\nactions/checkout@{digest}\n"
    (directory / transcript).write_text(
        pin + f"sgp_{digest}\nsourcegraph: {digest}\n", encoding="utf-8"
    )
    (directory / session / "solve.log").write_text(
        pin + "ghp_" + digest[:36] + "\n", encoding="utf-8"
    )
    (directory / "source.txt").write_text(pin, encoding="utf-8")
    command = ["gitleaks"] if not image else [
        "docker", "run", "--rm", "-v", f"{directory}:/repo:ro", "-w", "/repo", image
    ]
    run = subprocess.run([
        *command, "dir", ".", "--redact", "--no-banner", "--exit-code", "0",
        "--report-path", "/dev/stdout", "--report-format", "json"
    ], cwd=directory, capture_output=True, check=False)
    if run.returncode:
        raise RuntimeError(run.stderr.decode(errors="replace"))
    report = run.stdout
    observed = {(Path(row["File"]), row["StartLine"], row["RuleID"]) for row in json.loads(report)}
    expected = {
        (transcript, 3, "sourcegraph-access-token"),
        (transcript, 4, "session-sourcegraph-legacy"),
        (session / "solve.log", 3, "github-pat"),
        (Path("source.txt"), 2, "sourcegraph-access-token"),
    }
    if expected != observed:
        raise AssertionError(f"Missing {expected - observed}, unexpected {observed - expected}")
    print("Session checks passed. Prefixed, contextual, unrelated and non-session findings preserved.")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as work:
        check(Path(work), sys.argv[1] if len(sys.argv) > 1 else None)
