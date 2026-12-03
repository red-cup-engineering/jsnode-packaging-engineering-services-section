import assert from 'node:assert/strict';
import test from 'node:test';

import { assessArtifactVerification } from '../src/first-party-qualification.mjs';
import { inspectNativeRegistryLockProfile } from '../src/native-lock-delta.mjs';
import { inspectRawNativeMetadata, projectNativeMetadataQuery } from '../src/native-metadata-preparation.mjs';

const name = 'registry-package';
const registry = 'https://registry.example/';
const integrity = 'sha512-' + Buffer.alloc(64).toString('base64');

test('first-party qualification requires the exact canonical release spelling', () => {
  const release = { name, registry, integrity, sourceRevision: 'a'.repeat(40), repositoryId: 1 };
  for (const version of ['v1.2.3', '1.2.3+build', '1.2.3-alpha.01', '1.2.3\n']) {
    assert.equal(assessArtifactVerification({ release: { ...release, version } }).reason, 'INVALID_EXACT_RELEASE');
  }
  for (const version of ['1.2.3', '1.2.3-alpha.10']) {
    assert.equal(assessArtifactVerification({ release: { ...release, version } }).reason, 'VERIFICATION_NOT_RECEIVED');
  }
});

test('registry lock inspection retains semver 7.7.2 peer range grammar', () => {
  const version = '1.2.3+build';
  const key = name + '@' + version;
  function inspect(range) {
    return inspectNativeRegistryLockProfile({
      manifest: { name: 'consumer', dependencies: { [name]: version } },
      lock: {
        lockfileVersion: '9.0',
        importers: { '.': { dependencies: { [name]: { specifier: version, version } } } },
        packages: { [key]: { resolution: { integrity }, peerDependencies: { peer: range } } },
        snapshots: { [key]: {} },
      },
    });
  }
  assert.equal(inspect('0.x.2').accepted, true);
  assert.equal(inspect('^1.2.3 || 2.0.0-beta.1').accepted, true);
  assert.equal(inspect('1.2+build').reason, 'unsupported-package-peer-range');
  assert.equal(inspect('npm:replacement@1').reason, 'unsupported-package-peer-range');
});

test('metadata projection and inspection retain their separate version spelling rules', () => {
  function project(version) {
    const digest = 'a'.repeat(64);
    return projectNativeMetadataQuery({
      name, registry, selections: [{ name, registry, integrity, version }],
      canonical: {
        sourceHead: 'a'.repeat(40), manifestSHA256: digest, lockSHA256: digest,
        workspaceSHA256: digest, registryConfigurationSHA256: digest, selectionSHA256: digest,
      },
      policy: { minimumReleaseAge: 1, minimumReleaseAgeStrict: true },
      directory: '/native-query', cacheDirectory: '/native-cache',
    });
  }
  assert.equal(project('1.2.3+build').representative, '1.2.3+build');
  assert.throws(() => project('v1.2.3'), /exact integrity-only canonical selections/u);
  assert.throws(() => project('1.2.3-alpha.01'), /exact integrity-only canonical selections/u);
  const inspect = version => inspectRawNativeMetadata(Buffer.alloc(0), { name, selectedVersions: [version] });
  assert.notEqual(inspect(' v1.2.3+build ').reason, 'bounded-input-required');
  assert.equal(inspect('1.2.3-alpha.01').reason, 'bounded-input-required');
});
