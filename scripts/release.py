#!/usr/bin/env python3
"""Releases a new version that Orca installs and updates on its own.

    python3 scripts/release.py 0.2.0

Tests the plugin, bumps the version, commits and tags vX.Y.Z, lists the release in
orca-catalog.json, pushes both, and creates the GitHub release. Machines that added this
repository as an Orca catalog pick the release up on their own.

The catalog names whatever repository `origin` points at when this runs, so a fork or a
copy on another host lists itself the first time it releases. Nothing here names one owner.
"""
import argparse
import json
import os
import platform
import re
import shutil
import subprocess
import sys
from urllib.parse import urlsplit

MANIFEST = 'orca-plugin.json'
CATALOG = 'orca-catalog.json'
# Orca reads at most 32 releases per plugin and installs the first whose minimumOrca it meets.
MAX_RELEASES = 32
VERSION = re.compile(r'^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$')


class ReleaseError(Exception):
    pass


def run(args, capture=True, check=True):
    result = subprocess.run(args, text=True, capture_output=capture)
    if check and result.returncode != 0:
        detail = (result.stderr or result.stdout or '').strip() if capture else ''
        raise ReleaseError(f'{" ".join(args)} failed' + (f':\n{detail}' if detail else ''))
    return result


def git(*args, check=True):
    return run(['git', *args], check=check).stdout.strip()


def version_tuple(version):
    match = VERSION.match(version)
    if not match:
        raise ReleaseError(f'{version} is not a version like 1.2.3')
    return tuple(int(part) for part in match.groups())


def parse_remote(url):
    """Returns (catalog source URL, owner) for a Git remote.

    GitHub remotes become https://github.com/owner/repo.git, which Orca fetches with `gh auth
    setup-git` on any machine, whatever transport this clone uses. Other hosts keep their URL.
    """
    url = url.strip()
    scp = re.match(r'^(?:[^@/]+@)?([^:/]+):(?!//)(.+)$', url)
    if scp:
        host, path = scp.groups()
    else:
        parts = urlsplit(url)
        if parts.scheme not in ('https', 'ssh') or not parts.hostname:
            raise ReleaseError(f'origin is {url}; Orca installs only from https://, ssh:// or git@host:path remotes')
        if parts.scheme == 'https' and (parts.username or parts.password):
            raise ReleaseError('origin carries a username or token, which Orca refuses; remove it from the remote URL')
        host, path = parts.hostname, parts.path
    path = path.strip('/')
    segments = [segment for segment in path.removesuffix('.git').split('/') if segment]
    if len(segments) < 2:
        raise ReleaseError(f'cannot find an owner and repository in {url}')
    owner = segments[0]
    if host.lower() == 'github.com':
        return f'https://github.com/{owner}/{segments[1]}.git', owner
    return url, owner


def merge_catalog(catalog, *, manifest, owner, url, branch, entry, has_commit):
    """Returns the catalog with `entry` listed first for this plugin.

    Earlier releases stay listed, so Orca can fall back to one whose minimumOrca it meets,
    unless their commit is missing from this repository, as in a copy without full history.
    """
    plugin_id = f'{owner.lower()}.{manifest["id"]}'
    suffix = f'.{manifest["id"]}'
    plugins = list((catalog or {}).get('plugins') or [])
    previous = next((p for p in plugins if isinstance(p, dict) and str(p.get('id', '')).endswith(suffix)), {})
    others = [p for p in plugins if p is not previous]
    releases = [entry] + [
        release
        for release in previous.get('releases') or []
        if isinstance(release, dict) and release.get('version') != entry['version'] and has_commit(release.get('commit', ''))
    ]
    listing = {
        'id': plugin_id,
        'source': {'kind': 'git', 'url': url, 'ref': branch},
        'description': manifest.get('description') or previous.get('description') or manifest['name'],
        'categories': previous.get('categories') or ['notifications'],
        'releases': releases[:MAX_RELEASES],
    }
    return {
        'catalogVersion': 2,
        'name': manifest['name'],
        'owner': owner,
        'plugins': [listing, *others],
    }


def has_commit(commit):
    return bool(re.fullmatch(r'[0-9a-f]{40}', commit or '')) and \
        run(['git', 'cat-file', '-e', f'{commit}^{{commit}}'], check=False).returncode == 0


def write_json(path, value):
    with open(path, 'w', encoding='utf-8') as file:
        file.write(json.dumps(value, indent=2, ensure_ascii=False) + '\n')


def find_orca():
    """Orca's CLI. Bare `orca` on Linux outside Orca is usually the GNOME screen reader."""
    for candidate in (os.environ.get('ORCA_CLI'), os.environ.get('ORCA_CLI_COMMAND'), shutil.which('orca-ide')):
        if candidate:
            return candidate
    if platform.system() == 'Darwin' and shutil.which('orca'):
        return 'orca'
    raise ReleaseError("cannot find Orca's CLI; run this in an Orca terminal, or set ORCA_CLI to its path")


def orca_json(orca, *args):
    result = run([orca, *args, '--json'], check=False)
    try:
        reply = json.loads(result.stdout)
    except json.JSONDecodeError:
        raise ReleaseError(f'orca {" ".join(args)} failed:\n{(result.stderr or result.stdout).strip()}')
    if not reply.get('ok'):
        raise ReleaseError(f'orca {" ".join(args)} failed: {reply.get("error", {}).get("message", reply)}')
    return reply['result']


def check_ready(version, manifest, branch, push):
    if git('status', '--porcelain'):
        raise ReleaseError('the working tree has changes; commit or stash them first')
    current = manifest['version']
    if version_tuple(version) <= version_tuple(current):
        raise ReleaseError(f'{version} is not newer than the current {current}')
    tag = f'v{version}'
    if git('rev-parse', '-q', '--verify', f'refs/tags/{tag}', check=False):
        raise ReleaseError(f'tag {tag} already exists here')
    if not push:
        return
    if git('ls-remote', '--tags', 'origin', f'refs/tags/{tag}'):
        raise ReleaseError(f'tag {tag} already exists on origin')
    if git('ls-remote', '--heads', 'origin', f'refs/heads/{branch}'):
        git('fetch', '-q', 'origin', branch)
        if int(git('rev-list', '--count', f'HEAD..origin/{branch}')):
            raise ReleaseError(f'{branch} is behind origin/{branch}; pull first')


def release(version, push, github):
    os.chdir(git('rev-parse', '--show-toplevel'))
    with open(MANIFEST, encoding='utf-8') as file:
        manifest = json.load(file)
    branch = git('symbolic-ref', '-q', '--short', 'HEAD', check=False)
    if not branch:
        raise ReleaseError('HEAD is detached; check out the branch to release from')
    url, owner = parse_remote(git('remote', 'get-url', 'origin'))
    orca = find_orca()
    check_ready(version, manifest, branch, push)

    print(f'Testing {manifest["name"]} {manifest["version"]} before releasing {version}...')
    orca_json(orca, 'plugin', 'validate', '.')
    run([orca, 'plugin', 'test', '.'], capture=False)

    start = git('rev-parse', 'HEAD')
    tag = f'v{version}'
    try:
        manifest['version'] = version
        write_json(MANIFEST, manifest)
        git('commit', '-q', '-m', f'Release {tag}', '--', MANIFEST)
        git('tag', '-a', tag, '-m', tag)

        entry = orca_json(orca, 'plugin', 'release-entry', '.')['entry']
        head = git('rev-parse', 'HEAD')
        if entry.get('version') != version or entry.get('commit') != head:
            raise ReleaseError(f'release-entry described {entry.get("version")} at {entry.get("commit")}, not {version} at {head}')

        catalog = None
        if os.path.exists(CATALOG):
            with open(CATALOG, encoding='utf-8') as file:
                catalog = json.load(file)
        write_json(CATALOG, merge_catalog(catalog, manifest=manifest, owner=owner, url=url, branch=branch, entry=entry, has_commit=has_commit))
        checked = orca_json(orca, 'plugin', 'validate', CATALOG)
        if not checked.get('valid', False):
            raise ReleaseError(f'{CATALOG} is invalid: {checked.get("errors")}')
        git('add', CATALOG)
        git('commit', '-q', '-m', f'List {tag} in {CATALOG}', '--', CATALOG)
    except BaseException:
        # The tree was clean at the start, so going back to it loses nothing.
        git('tag', '-d', tag, check=False)
        git('reset', '-q', '--hard', start, check=False)
        raise

    if not push:
        print(f'\nCommitted and tagged {tag} without pushing. To publish it:\n  git push --atomic origin {branch} {tag}')
        return

    # Atomic, so the catalog never names a tag that origin lacks, or the reverse.
    try:
        run(['git', 'push', '--atomic', 'origin', f'HEAD:refs/heads/{branch}', f'refs/tags/{tag}'], capture=False)
    except ReleaseError:
        raise ReleaseError(f'push failed; {tag} is committed and tagged here. Fix the cause, then run:\n  git push --atomic origin {branch} {tag}')

    if github and url.startswith('https://github.com/') and shutil.which('gh'):
        repo = url.removeprefix('https://github.com/').removesuffix('.git')
        made = run(['gh', 'release', 'create', tag, '--repo', repo, '--title', tag, '--generate-notes', '--verify-tag'], check=False)
        # Orca reads the catalog, not GitHub releases, so a failure here does not stop the update.
        print(made.stdout.strip() if made.returncode == 0 else f'warning: GitHub release not created: {made.stderr.strip()}')

    plugin_id = f'{owner.lower()}.{manifest["id"]}'
    catalog_ref = '' if branch == 'main' else f' --ref {branch}'
    print(f'\nReleased {tag}. Machines with this catalog update within about 18 hours.')
    print(f'To install on a new machine:\n  orca plugin catalog add {url}{catalog_ref}\n  orca plugin install {plugin_id}')


def main():
    parser = argparse.ArgumentParser(description='Release a new version of this Orca plugin.')
    parser.add_argument('version', help='the new version, such as 0.2.0')
    parser.add_argument('--no-push', action='store_true', help='commit and tag locally, and push nothing')
    parser.add_argument('--no-github-release', action='store_true', help='push, but do not create a GitHub release')
    options = parser.parse_args()
    try:
        release(options.version, push=not options.no_push, github=not options.no_github_release)
    except ReleaseError as error:
        print(f'release failed: {error}', file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
