"""文書リンク・機能の利用場面を確認する。"""
from pathlib import Path
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs'
errors = []
features = sorted((DOCS / 'features').glob('*.md'))
required = ['利用場面', '得られる結果', '体験の流れ', '作る範囲', '作らないこと', '受け入れ条件', '未決事項']
for path in features:
    body = path.read_text()
    for heading in required:
        if f'## {heading}' not in body:
            errors.append(f'{path.relative_to(ROOT)}: 見出しがありません: {heading}')
    # Each acceptance criterion carries a permanent ID, such as F17-AC3, that
    # issues, pull requests and tests refer to.
    number = int(re.match(r'f(\d+)-', path.name).group(1))
    plain = re.sub(r'```.*?```', '', body, flags=re.S)
    criteria = re.search(r'^## 受け入れ条件\n(.*?)(?=^## |\Z)', plain, re.S | re.M)
    seen = set()
    for line in (criteria.group(1) if criteria else '').splitlines():
        if re.match(r'\s+([-*+] |\d+[.)] )', line):
            errors.append(f'{path.relative_to(ROOT)}: 受け入れ条件は字下げせず、1 行に 1 つ書いてください: {line[:40]}')
            continue
        if re.match(r'(\* |\+ |\d+[.)] )', line):
            errors.append(f'{path.relative_to(ROOT)}: 受け入れ条件は「- 」で始めてください: {line[:40]}')
            continue
        if not line.startswith('- '):
            continue
        tagged = re.match(r'- \*\*F(\d+)-AC(\d+)\*\* \S', line)
        if not tagged:
            errors.append(f'{path.relative_to(ROOT)}: 受け入れ条件に ID がありません: {line[:40]}')
        elif not re.match(r'- \*\*F\d{2}-AC[1-9]\d*\*\* ', line):
            errors.append(f'{path.relative_to(ROOT)}: ID は F17-AC3 の形で書いてください: {line[:40]}')
        elif int(tagged.group(1)) != number:
            errors.append(f'{path.relative_to(ROOT)}: ID の機能番号がファイルと違います: {line[:40]}')
        elif tagged.group(2) in seen:
            errors.append(f'{path.relative_to(ROOT)}: ID が重複しています: F{number:02d}-AC{tagged.group(2)}')
        else:
            seen.add(tagged.group(2))
    if not seen:
        errors.append(f'{path.relative_to(ROOT)}: 受け入れ条件がありません')
    if not re.search(r'[\u3040-\u30ff\u4e00-\u9fff]', body):
        errors.append(f'{path}: 日本語の説明がありません')

for path in [ROOT / 'README.md', ROOT / 'README.ja.md', *DOCS.rglob('*.md')]:
    body = path.read_text()
    if re.search(r'\[F\d+\]\(', body):
        errors.append(f'{path.relative_to(ROOT)}: 番号だけでなく機能名をリンクに使ってください')
    if body.count('```') % 2:
        errors.append(f'{path}: コードブロックが閉じていません')
    for block in re.findall(r'```json\n(.*?)\n```', body, re.S):
        json.loads(block)
    for target in re.findall(r'\]\(([^)]+)\)', body):
        if re.match(r'^[a-z]+:|^#', target):
            continue
        if not (path.parent / target.split('#')[0]).exists():
            errors.append(f'{path.relative_to(ROOT)}: リンク先がありません: {target}')

# Evaluate the same typed builders as cf instead of parsing TypeScript with regexes.
worker = json.loads(subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import config from './cloudflare.config.ts'; console.log(JSON.stringify(config.worker))"
], cwd=ROOT))
settings = ('ACCESS_TEAM', 'ACCESS_AUDIENCE', 'SENDING_DOMAINS')


def check_binding_docs(guide, env):
    bindings = worker['env']
    documented = set(re.findall(r'^\| `(\w+)` \|', guide, re.M))
    required = {'DB', 'RAW', 'JOBS', 'EMAIL', 'ASSETS', 'AI'}
    if documented != required:
        errors.append(f'self-hosting.md: binding table differs: {documented ^ required}')
    for variable in sorted(set(bindings) | documented | {'LOCAL_OPERATOR'}):
        if not re.search(r'^\s+' + variable + r'\??:', env, re.M):
            errors.append(f'self-hosting.md: unknown Worker binding or variable: {variable}')


def check_resources(guide):
    """Check the resource table and return the cf commands that create them."""
    bindings = worker['env']
    queues = [t for t in worker['triggers'] if t['type'] == 'queue']
    jobs = bindings.get('JOBS', {}).get('name')
    if len(queues) != 1 or queues[0].get('name') != jobs:
        errors.append('cloudflare.config.ts: queue consumer must match JOBS')
    resources = [
        ('DB', 'd1 create --name', bindings.get('DB', {}).get('name')),
        ('RAW', 'r2 buckets create --name', bindings.get('RAW', {}).get('name')),
        ('JOBS', 'queues create --queue-name', jobs),
        ('JOBS', 'queues create --queue-name', queues[0].get('deadLetterQueue') if queues else None),
    ]
    commands = []
    for key, command, name in resources:
        if not name or not re.search(r'^\| `' + key + r'` \| .*`' + re.escape(name) + r'`', guide, re.M):
            errors.append(f'self-hosting.md: resource mismatch for {key}')
        commands.append(f'{command} {name}')
    return commands


def check_self_hosting():
    guide = (DOCS / 'dev/self-hosting.md').read_text()
    check_binding_docs(guide, (ROOT / 'src/core/settings/bindings.d.ts').read_text())
    for name in settings:
        if f'{name}: bindings.text(' not in guide:
            errors.append(f'self-hosting.md: missing text setting: {name}')
    commands = ['d1 migrations apply 00000000-0000-4000-8000-000000000001 --local --dir migrations',
                'd1 migrations apply "${D1_ID:?}" --dir migrations', 'deploy --prebuilt']
    for command in [*commands, *check_resources(guide)]:
        if f'\npnpm exec cf {command}\n' not in guide:
            errors.append(f'self-hosting.md: missing cf command: {command}')
    local = re.findall(r'<!-- verify:(\w+) -->\n```sh', guide)
    if local != ['install', 'serve', 'configure', 'export']:
        errors.append('self-hosting.md: local commands expected in installation order')
    check_host_tools(guide)


def check_host_tools(guide):
    package = json.loads((ROOT / 'package.json').read_text())
    for name in re.findall(r'^pnpm ([\w:-]+)', guide, re.M):
        if name not in {'install', 'exec'} and name not in package['scripts']:
            errors.append(f'self-hosting.md: unknown package script: {name}')
    binaries = package['dependencies'] | package['devDependencies']
    for binary in re.findall(r'^pnpm exec ([\w-]+)', guide, re.M):
        if binary not in binaries:
            errors.append(f'self-hosting.md: unknown package executable: {binary}')
    for file in re.findall(r'(?:node|python3) ((?:cli|scripts)/[\w./-]+)', guide):
        if not (ROOT / file).is_file():
            errors.append(f'self-hosting.md: unknown script: {file}')


def check_package(package):
    for file in ['wrangler.jsonc', 'wrangler.json', 'wrangler.toml', 'wrangler.config.ts', '.dev.vars.example']:
        if (ROOT / file).exists():
            errors.append(f'{file}: unexpected file for cf deployment')
    dev = package['devDependencies']
    if not dev.get('cf') or 'wrangler' in dev:
        errors.append('package.json: expected cf without wrangler in devDependencies')
    if 'deploy' in package['scripts'] or 'bindings' in package.get('cloudflare', {}):
        errors.append('package.json: remove legacy deploy script and binding prompts')
    node = (ROOT / '.node-version').read_text().strip()
    if package['engines']['node'] != node + '.x':
        errors.append(f".node-version ({node}) must match package.json engines ({package['engines']['node']})")


def check_bindings():
    bindings = worker['env']
    # A fork fills the three settings in, so they only have to be plain text.
    if bindings.get('ENVIRONMENT') != {'type': 'text', 'value': 'production'}:
        errors.append('cloudflare.config.ts: incorrect text binding: ENVIRONMENT')
    for key in settings:
        binding = bindings.get(key, {})
        if binding.get('type') != 'text' or not isinstance(binding.get('value'), str):
            errors.append(f'cloudflare.config.ts: incorrect text binding: {key}')
    for key, kind in {'DB': 'd1', 'RAW': 'r2', 'JOBS': 'queue', 'EMAIL': 'send-email', 'ASSETS': 'assets'}.items():
        if bindings.get(key, {}).get('type') != kind:
            errors.append(f'cloudflare.config.ts: expected {kind} for {key}')
    if 'LOCAL_OPERATOR' in bindings or any(b['type'] == 'secret' for b in bindings.values()):
        errors.append('cloudflare.config.ts: unexpected local operator or secret')


def check_deploy_button():
    check_package(json.loads((ROOT / 'package.json').read_text()))
    check_bindings()
    url = 'https://deploy.workers.cloudflare.com/?url=https://github.com/piconic-ai/helpdesk'
    for page in ['README.md', 'README.ja.md', 'docs/dev/self-hosting.md']:
        if f"]({url})" not in (ROOT / page).read_text():
            errors.append(f'{page}: Deploy to Cloudflare button is missing')


check_self_hosting()
check_deploy_button()
if errors:
    raise SystemExit('\n'.join(errors))
print(f'機能 {len(features)} 件、Markdown リンク、JSON、セルフホスト手順と設定を確認しました。')
