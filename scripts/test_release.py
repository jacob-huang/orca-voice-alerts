"""Run with: python3 -m unittest discover -s scripts"""
import unittest

from release import ReleaseError, merge_catalog, parse_remote, version_tuple

MANIFEST = {'id': 'voice-alerts', 'name': 'Voice Alerts', 'description': 'Speaks alerts.', 'version': '0.2.0'}


def entry(version, commit):
    return {'version': version, 'commit': commit, 'contentHash': 'h' + version, 'execution': 'trusted-worker', 'minimumOrca': '1.4.248', 'name': 'Voice Alerts'}


class ParseRemote(unittest.TestCase):
    def test_github_remotes_become_https(self):
        for url in (
            'https://github.com/someone/orca-voice-alerts.git',
            'https://github.com/someone/orca-voice-alerts',
            'git@github.com:someone/orca-voice-alerts.git',
            'ssh://git@github.com/someone/orca-voice-alerts.git',
        ):
            self.assertEqual(parse_remote(url), ('https://github.com/someone/orca-voice-alerts.git', 'someone'), url)

    def test_other_hosts_keep_their_url(self):
        url = 'git@gitlab.example.com:team/sub/voice.git'
        self.assertEqual(parse_remote(url), (url, 'team'))

    def test_refuses_what_orca_refuses(self):
        for url in ('https://user:token@github.com/a/b.git', '/home/me/repo.git', 'file:///home/me/repo.git', 'https://github.com/a'):
            with self.assertRaises(ReleaseError, msg=url):
                parse_remote(url)


class MergeCatalog(unittest.TestCase):
    def merge(self, catalog, owner='someone', has_commit=lambda commit: True, new=None):
        return merge_catalog(
            catalog,
            manifest=MANIFEST,
            owner=owner,
            url=f'https://github.com/{owner}/orca-voice-alerts.git',
            branch='main',
            entry=new or entry('0.2.0', 'b' * 40),
            has_commit=has_commit,
        )

    def test_starts_a_catalog(self):
        catalog = self.merge(None)
        self.assertEqual(catalog['catalogVersion'], 2)
        self.assertEqual(catalog['owner'], 'someone')
        [plugin] = catalog['plugins']
        self.assertEqual(plugin['id'], 'someone.voice-alerts')
        self.assertEqual(plugin['source'], {'kind': 'git', 'url': 'https://github.com/someone/orca-voice-alerts.git', 'ref': 'main'})
        self.assertEqual([r['version'] for r in plugin['releases']], ['0.2.0'])

    def test_lists_the_new_release_first_and_keeps_older_ones(self):
        old = self.merge(None, new=entry('0.1.0', 'a' * 40))
        self.assertEqual([r['version'] for r in self.merge(old)['plugins'][0]['releases']], ['0.2.0', '0.1.0'])

    def test_a_fork_lists_itself_and_keeps_releases_it_has(self):
        upstream = self.merge(None, owner='upstream', new=entry('0.1.0', 'a' * 40))
        upstream['plugins'][0]['categories'] = ['custom']
        fork = self.merge(upstream, owner='Forker')
        [plugin] = fork['plugins']
        self.assertEqual(fork['owner'], 'Forker')
        self.assertEqual(plugin['id'], 'forker.voice-alerts')
        self.assertEqual(plugin['source']['url'], 'https://github.com/Forker/orca-voice-alerts.git')
        self.assertEqual(plugin['categories'], ['custom'])
        self.assertEqual([r['version'] for r in plugin['releases']], ['0.2.0', '0.1.0'])

    def test_drops_releases_whose_commit_is_missing(self):
        old = self.merge(None, new=entry('0.1.0', 'a' * 40))
        merged = self.merge(old, has_commit=lambda commit: commit != 'a' * 40)
        self.assertEqual([r['version'] for r in merged['plugins'][0]['releases']], ['0.2.0'])

    def test_replaces_a_re_released_version_and_caps_the_list(self):
        catalog = self.merge(None, new=entry('0.0.0', 'c' * 40))
        catalog['plugins'][0]['releases'] = [entry(f'0.1.{n}', 'a' * 40) for n in range(40, 0, -1)] + [entry('0.2.0', 'd' * 40)]
        releases = self.merge(catalog)['plugins'][0]['releases']
        self.assertEqual(len(releases), 32)
        self.assertEqual(releases[0]['commit'], 'b' * 40)
        self.assertEqual(sum(r['version'] == '0.2.0' for r in releases), 1)

    def test_keeps_other_plugins(self):
        catalog = self.merge(None)
        catalog['plugins'].append({'id': 'someone.other', 'releases': []})
        self.assertEqual([p['id'] for p in self.merge(catalog)['plugins']], ['someone.voice-alerts', 'someone.other'])


class VersionTuple(unittest.TestCase):
    def test_compares_numerically(self):
        self.assertLess(version_tuple('0.9.0'), version_tuple('0.10.0'))

    def test_refuses_other_forms(self):
        for version in ('v1.0.0', '1.0', '01.0.0', '1.0.0-beta'):
            with self.assertRaises(ReleaseError, msg=version):
                version_tuple(version)


if __name__ == '__main__':
    unittest.main()
