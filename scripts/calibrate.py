"""QA-42. Nur Ergebnisse eines unveränderten Quellstands zusammen anzeigen."""
import hashlib
import json
from pathlib import Path
import subprocess
import time
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
JACOCO = 'apps/backend/build/verification/jacoco/test/jacocoTestReport.xml'
PG = 'apps/backend/build/registration/jacoco/jacocoPostgresReport/jacocoPostgresReport.xml'
RUNS = [
    ('Web und Pakete', 'npm run coverage', 'coverage/coverage-summary.json'),
    ('Android', 'npm run coverage:android', 'apps/mobile/coverage/lcov.info'),
    ('Backend', 'npm run test:backend', JACOCO),
    ('PostgreSQL', 'npm run test:registration', PG),
    ('PIT', 'docker compose run --rm --no-deps backend-test ./gradlew --no-daemon pitRegistration',
     'apps/backend/build/verification/pit-registration/mutations.xml'),
    ('Stryker', 'npm run mutation', 'reports/mutation/mutation.json'),
]


def revision():
    digest = hashlib.sha256()
    files = subprocess.check_output(['git', 'ls-files', '-co', '--exclude-standard', '-z'], cwd=ROOT)
    for name in sorted(files.decode().split('\0')):
        if name and (ROOT / name).is_file() and not name.startswith('docs/') and not name.endswith('.md'):
            digest.update(name.encode() + b'\0')
            digest.update(hashlib.sha256((ROOT / name).read_bytes()).digest())
    return digest.hexdigest()


def counts(path):
    if path.name == 'coverage-summary.json':
        data = json.loads(path.read_text())['total']
        return {key: (data[key]['covered'], data[key]['total']) for key in ('lines', 'branches')}
    if path.name == 'lcov.info':
        lines = path.read_text().splitlines()
        def total(prefix):
            return sum(int(line.split(':')[1]) for line in lines if line.startswith(prefix + ':'))
        return {'lines': (total('LH'), total('LF')), 'branches': (total('BRH'), total('BRF'))}
    if path.name == 'mutation.json':
        mutants = [m for f in json.loads(path.read_text())['files'].values() for m in f['mutants']]
        valid = [m for m in mutants if m['status'] in ('Killed','Timeout','Survived','NoCoverage')]
        return {'mutation': (sum(m['status'] in ('Killed','Timeout') for m in valid), len(valid))}
    root = ET.parse(path).getroot()
    if path.name == 'mutations.xml':
        return {'mutation': (sum(m.get('detected') == 'true' for m in root), len(root))}
    def metrics(nodes):
        result = {}
        for label, kind in [('lines','LINE'), ('branches','BRANCH')]:
            values = [c for node in nodes for c in node.findall(f"counter[@type='{kind}']")]
            covered = sum(int(c.get('covered')) for c in values)
            result[label] = (covered, covered + sum(int(c.get('missed')) for c in values))
        return result
    groups = {'Registrierung': ['RegistrationService','JdbcAccountStore'],
              'Validierung': ['RegistrationValidation'],
              'Idempotenz': ['Idempotency','ReplayStore','JsonInput','Users']}
    result = metrics([root])
    for name, classes in groups.items():
        result[name] = metrics([node for node in root.findall('package/sourcefile')
                                if node.get('name').removesuffix('.java') in classes])
    return result


def display(report, candidate):
    print('Quellstand', candidate, '· Richtwerte ohne Sperre')
    print('| Bereich | Zeilen | Zweige | Mutation | Soll (%) | Sekunden |')
    print('|---|---|---|---|---|---|')
    def row(label, data, duration, critical=False):
        def value(key):
            hit, total = data.get(key, (0, 0))
            return f'{hit}/{total} ({hit/total:.1%})' if total else 'k. A.'
        print('|', label, '|', value('lines'), '|', value('branches'), '|', value('mutation'),
              '|', '90/90/85' if critical else '80/75/70', '|', duration, '|')
    for label, _, _ in RUNS:
        run = report.get(label, {})
        data = run.get('data', {}) if run.get('revision') == candidate else {}
        row(label, data, run.get('duration','–') if data else 'fehlt/veraltet', label == 'PIT')
        if label in ('Backend', 'PostgreSQL'):
            for group in ('Registrierung','Validierung','Idempotenz'):
                row(label + ' · ' + group, data.get(group, {}), '–', True)


if __name__ == '__main__':
    import sys
    output = ROOT / 'coverage-calibration.json'
    candidate = revision()
    report = json.loads(output.read_text()) if output.exists() else {}
    failed = []
    for label, command, file in RUNS:
        if '--run' not in sys.argv or (len(sys.argv) > 2 and label not in sys.argv[2:]):
            continue
        start = time.time()
        status = subprocess.run(command.split(), cwd=ROOT)
        path = ROOT / file
        report.pop(label, None)
        if (status.returncode == 0 and path.exists() and path.stat().st_mtime >= start - 1
                and revision() == candidate):
            report[label] = dict(revision=candidate, duration=round(time.time()-start,1), data=counts(path))
        else:
            failed.append(label)
        output.write_text(json.dumps(report, indent=2))
    display(report, revision())
    if failed:
        sys.exit('Fehlende Nachweise: ' + ', '.join(failed))
