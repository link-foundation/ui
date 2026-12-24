"""Bundle job transcripts and compare each Git tree with the audited UI base."""
import collections
import difflib
from itertools import islice
import json
from pathlib import Path
import re
import subprocess
import sys
import zipfile


base = '2f56a835163713dbc7390a1c7d0d94d1cc7d9a15'
source = Path(sys.argv[1])
output = Path('dev/log/issues/353/pulls/354')
if len(sys.argv) > 2:
    revision = sys.argv[2]
    if not re.fullmatch('[a-f0-9]{8,40}', revision):
        raise ValueError('Expected Git revision')
    output /= revision
    output.mkdir(exist_ok=True)

def bundle_annotations(files, dest):
    # Keep one entry per line so links to a specific job stay readable.
    rows = []
    for path in sorted(files):
        annotations = json.loads(path.read_text())
        if isinstance(annotations, list):
            rows.append(f'  "{path.stem}": ' + json.dumps(annotations, ensure_ascii=False))
    if rows:
        dest.write_text('{\n' + ',\n'.join(rows) + '\n}\n')


if len(sys.argv) > 2:
    bundle_annotations((source / 'annotations').glob('*.json'), output / 'annotations.json')

# Keep line numbers stable. Omit signed download parameters, credentials,
# address literals and the duplicate per-step copies of job output.
private = re.compile(
    rb'https?://[^/\s]+@|(?<=\?)\S*(?:sig|token|X-Amz-Signature)=[^\s]+|'
    rb'\b(?:gh[pousr]_|github_pat_|npm_)[a-zA-Z0-9_]{24,}|'
    rb'\beyJ[\w-]{12,}\.[\w-]{10,}\.[\w-]+|'
    rb'\b(?:\d{1,3}\.){3}\d{1,3}\b', re.I)
with zipfile.ZipFile(output / 'runs.zip', 'w', zipfile.ZIP_DEFLATED) as dest:
    index = ['run\tworkflow\tstart UTC\tend UTC\tconclusion\tjobs\ttranscripts\tlines']
    for path in sorted((source / 'zips').glob('*.zip')):
        metadata = source / 'logs' / (path.stem + '.json')
        info = json.loads(metadata.read_text())
        dest.writestr(path.stem + '/jobs.json', metadata.read_bytes())
        count = lines = 0
        with zipfile.ZipFile(path) as archive:
            for name in archive.namelist():
                if not re.match(r'^\d+_[^/]+\.txt$', name):
                    continue
                count += 1
                with archive.open(name) as job, dest.open(path.stem + '/' + name, 'w') as stream:
                    while chunk := list(islice(job, 1500)):
                        lines += len(chunk)
                        stream.write(private.sub(b'[redacted]', b''.join(chunk)))
        index.append('\t'.join(map(str, (path.stem, info['workflowName'], info['createdAt'],
                    info['updatedAt'], info['conclusion'], len(info['jobs']), count, lines))))
    (output / 'runs.tsv').write_text('\n'.join(index) + '\n')

if len(sys.argv) > 2:
    sys.exit(0)

def git(*args):
    return subprocess.check_output(['git', *args])

ui = {}
for row in git('ls-tree', '-r', '-z', base).decode().split('\0'):
    if row:
        fields, path = row.split('\t', 1)
        ui[path] = fields.split()[-1]

def category(path):
    if path.startswith('.github/workflows/'):
        return 'workflow'
    if path.startswith('.github/actions/'):
        return 'action'
    if re.search(r'(^|/)(scripts|ci|.husky)/|\.(ps1|sh|py|mjs)$|Dockerfile|^\.', path):
        return 'tooling'
    return 'other'

with zipfile.ZipFile(output / 'comparison.zip', 'w', zipfile.ZIP_DEFLATED) as dest:
    for language in ['js', 'swift', 'kotlin', 'python']:
        tree = json.loads((source / 'trees' / (language + '.json')).read_text())
        assert not tree['truncated']
        template = {e['path']: e['sha'] for e in tree['tree'] if e['type'] != 'tree'}
        names = collections.defaultdict(list)
        for file in ui:
            names[Path(file).name].append(file)
        rows = ['path\tgroup\tUI blob\ttemplate blob\tstatus\tUI counterpart\tmatching lines\tUI lines\ttemplate lines']
        counts = collections.Counter()
        for path in sorted(ui.keys() | template.keys()):
            group = category(path)
            counterpart = path if path in ui else ''
            details = ['', '', '']
            status = 'UI only'
            if path in template:
                status = 'template only'
                if path in ui:
                    status = 'same' if ui[path] == template[path] else 'different'
                elif len(names[Path(path).name]) == 1:
                    counterpart = names[Path(path).name][0]
                if counterpart and group != 'other' and not path.endswith('lock.json'):
                    left = git('show', base + ':' + counterpart).splitlines()
                    right = (source / 'trees' / language / path).read_bytes().splitlines()
                    matcher = difflib.SequenceMatcher(None, left, right)
                    details = [str(sum(m.size for m in matcher.get_matching_blocks())),
                               str(len(left)), str(len(right))]
                counts[status] += 1
                counts[group] += 1
            rows.append('\t'.join([path, group, ui.get(path,''), template.get(path,''),
                                    status, counterpart, *details]))
        dest.writestr(language + '.tsv', '\n'.join(rows)+'\n')
        print(language, len(template), dict(counts))
