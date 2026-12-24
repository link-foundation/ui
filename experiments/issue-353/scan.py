"""Review full GitHub job transcripts in bounded chunks (ignore duplicate step files)."""
from itertools import islice
from pathlib import Path
import re
import sys
import zipfile


for path in sorted(Path(sys.argv[1]).glob('*.zip')):
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            if not re.match(r'^\d+_', name):
                continue
            seen = set()
            with archive.open(name) as job:
                line = 0
                while chunk := list(islice(job, 1500)):
                    for raw in chunk:
                        line += 1
                        text = re.sub(r'\x1b\[[\d;]*m', '', raw.decode('utf8', 'replace')).strip().partition('Z ')[2]
                        if not re.search(r'^[we]: |\b(warn(ing)?s?|error|failed|deprecated|deprecationwarning|experimentalwarning|vulnerabilities|timed out|panic|exception|cancelled)\b', text, re.I):
                            continue
                        key = re.sub(r'\d+', '#', text)
                        if key not in seen:
                            print(path.stem, name, line, text[:400], sep='\t')
                            seen.add(key)
