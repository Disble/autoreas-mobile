/**
 * Fixture tests for the in-app updater's release contract (`scripts/lib/release-update-manifest.mjs`,
 * driven by `scripts/release-update-manifest.mjs`; odd/tasks/apk-updater.md, S8). They pin the
 * manifest the app will validate: generation from badging + APK bytes, the validator's rejections,
 * the never-backwards rule, the `apksigner` output parser (both output shapes) and the published
 * copy comparison. The module is plain ESM, so it is transformed to CommonJS in memory with babel
 * (same recipe as `release-native-gate.test.ts`); the CLI is also exercised end to end.
 */

import { transformFileSync } from '@babel/core';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type {
  checkMonotonic as CheckMonotonic,
  generateManifest as GenerateManifest,
  manifestsEqual as ManifestsEqual,
  parseSignerDigest as ParseSignerDigest,
  validateManifest as ValidateManifest,
} from '../../scripts/lib/release-update-manifest.mjs';

/** The release-contract surface, typed from the statically imported helper values. */
type UpdateManifestModule = {
  checkMonotonic: typeof CheckMonotonic;
  generateManifest: typeof GenerateManifest;
  manifestsEqual: typeof ManifestsEqual;
  parseSignerDigest: typeof ParseSignerDigest;
  validateManifest: typeof ValidateManifest;
};

/** Loads `scripts/lib/release-update-manifest.mjs` by transforming it to CJS and evaluating it. */
function loadModule(): UpdateManifestModule {
  const file = path.resolve(__dirname, '../../scripts/lib/release-update-manifest.mjs');
  const result = transformFileSync(file, {
    babelrc: false,
    configFile: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  });
  const { code } = result ?? {};
  if (!code) throw new Error(`babel produced no code for ${file}`);
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', code)(require, module, module.exports);
  return module.exports as UpdateManifestModule;
}

/** The real contract surface, loaded from source. */
const { checkMonotonic, generateManifest, manifestsEqual, parseSignerDigest, validateManifest } = loadModule();

/** The CLI entry point, run as a child process by the end-to-end cases. */
const ENTRY = path.resolve(__dirname, '../../scripts/release-update-manifest.mjs');
/** The v2.8.2 signer digest the workflow pins. */
const PINNED = '10a18376188a6c13e84300e0d36bb38b51e2a214dc56495d0c37eb084e6b8b7d';
/** The package line shape aapt2 dump badging prints. */
const BADGING = "package: name='com.autoreas.mobile' versionCode='42' versionName='2.9.0' compileSdkVersion='36'\nsdkVersion:'24'\n";
/** Stand-in APK bytes: only size and SHA-256 matter to the manifest. */
const APK_BYTES = Buffer.from('not really an apk');

/** Inputs for `generateManifest` that pass the contract. */
function validInput(overrides: Record<string, unknown> = {}) {
  return {
    badging: BADGING,
    apkBytes: APK_BYTES,
    apkName: 'autoreas-mobile-2.9.0-android.apk',
    tag: 'v2.9.0',
    repo: 'Disble/autoreas-mobile',
    notes: '\n  - fixes\n\n',
    signerSha256: PINNED,
    ...overrides,
  };
}

/** A manifest that passes the contract, for validator and comparison cases. */
function validManifest(overrides: Record<string, unknown> = {}) {
  return { ...generateManifest(validInput()), ...overrides };
}

describe('generateManifest', () => {
  it('builds a valid, tag-pinned manifest from badging and the APK bytes', () => {
    const manifest = generateManifest(validInput());
    expect(manifest).toEqual({
      versionName: '2.9.0',
      versionCode: 42,
      apkUrl: 'https://github.com/Disble/autoreas-mobile/releases/download/v2.9.0/autoreas-mobile-2.9.0-android.apk',
      apkSize: APK_BYTES.length,
      apkSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      signingCertSha256: PINNED,
      minSupportedVersionCode: 0,
      notes: '- fixes',
    });
    expect(validateManifest(manifest)).toEqual([]);
  });

  it('carries minSupportedVersionCode through', () => {
    expect(generateManifest(validInput({ minSupportedVersionCode: 40 })).minSupportedVersionCode).toBe(40);
  });

  it('fails when the badging has no versionCode', () => {
    const badging = "package: name='com.autoreas.mobile' versionName='2.9.0'\n";
    expect(() => generateManifest(validInput({ badging }))).toThrow('no versionCode');
  });

  it('fails when the signer digest is not 64 lowercase hex', () => {
    expect(() => generateManifest(validInput({ signerSha256: 'abc' }))).toThrow('signingCertSha256');
  });
});

describe('validateManifest', () => {
  it('rejects a /latest/ apkUrl', () => {
    const errors = validateManifest(validManifest({ apkUrl: 'https://github.com/Disble/autoreas-mobile/releases/latest/download/x.apk' }));
    expect(errors).toEqual([expect.stringContaining('/latest/')]);
  });

  it('rejects a foreign host, a zero size, uppercase hashes, a negative minimum and non-string notes', () => {
    expect(validateManifest(validManifest({ apkUrl: 'https://evil.example/x.apk' }))).toHaveLength(1);
    expect(validateManifest(validManifest({ apkSize: 0 }))).toHaveLength(1);
    expect(validateManifest(validManifest({ apkSha256: PINNED.toUpperCase() }))).toHaveLength(1);
    expect(validateManifest(validManifest({ minSupportedVersionCode: -1 }))).toHaveLength(1);
    expect(validateManifest(validManifest({ notes: null }))).toHaveLength(1);
    expect(validateManifest(validManifest({ versionCode: 1.5, versionName: '' }))).toHaveLength(2);
  });

  it('accepts objects.githubusercontent.com and empty notes', () => {
    expect(validateManifest(validManifest({ apkUrl: 'https://objects.githubusercontent.com/x.apk', notes: '' }))).toEqual([]);
  });
});

describe('checkMonotonic', () => {
  const next = { versionCode: 10 };

  it('passes for a higher versionCode and for the first publish', () => {
    expect(checkMonotonic({ versionCode: 9 }, next).ok).toBe(true);
    expect(checkMonotonic(null, next).ok).toBe(true);
  });

  it('fails for an equal or lower versionCode', () => {
    expect(checkMonotonic({ versionCode: 10 }, next).ok).toBe(false);
    expect(checkMonotonic({ versionCode: 11 }, next).ok).toBe(false);
  });
});

describe('parseSignerDigest', () => {
  it('reads the V2 Signer form, ignoring the SHA-1 line', () => {
    const output = [
      'V2 Signer: certificate DN: CN=, OU=, O=, L=, ST=, C=',
      `V2 Signer: certificate SHA-256 digest: ${PINNED}`,
      'V2 Signer: certificate SHA-1 digest: 6a8bcbe8c8a85d9fcd33a183a41619cb61706a0d',
    ].join('\n');
    expect(parseSignerDigest(output)).toBe(PINNED);
  });

  it('reads the Signer #1 form and accepts the same digest for several schemes', () => {
    const output = `Signer #1 certificate SHA-256 digest: ${PINNED.toUpperCase()}\nV2 Signer: certificate SHA-256 digest: ${PINNED}\n`;
    expect(parseSignerDigest(output)).toBe(PINNED);
  });

  it('fails for two distinct signers and for none', () => {
    const other = 'f'.repeat(64);
    expect(() => parseSignerDigest(`Signer #1 certificate SHA-256 digest: ${PINNED}\nSigner #2 certificate SHA-256 digest: ${other}\n`)).toThrow('one signer');
    expect(() => parseSignerDigest('Verifies\n')).toThrow('no signer');
  });
});

describe('manifestsEqual', () => {
  it('ignores key order and detects any differing value', () => {
    const manifest = validManifest();
    expect(manifestsEqual(manifest, Object.fromEntries(Object.entries(manifest).reverse()))).toBe(true);
    expect(manifestsEqual(manifest, { ...manifest, versionCode: 43 })).toBe(false);
  });
});

describe('release-update-manifest CLI', () => {
  let scratch: string;
  beforeEach(() => {
    scratch = mkdtempSync(path.join(tmpdir(), 'update-manifest-'));
  });
  afterEach(() => rmSync(scratch, { recursive: true, force: true }));

  it('generate prints a manifest that the validator accepts; parse-signers reads stdin', () => {
    writeFileSync(path.join(scratch, 'badging.txt'), BADGING);
    writeFileSync(path.join(scratch, 'app.apk'), APK_BYTES);
    writeFileSync(path.join(scratch, 'notes.md'), '- fixes\n');
    const stdout = execFileSync(
      'node',
      [ENTRY, 'generate', '--badging', path.join(scratch, 'badging.txt'), '--apk', path.join(scratch, 'app.apk'), '--tag', 'v2.9.0', '--repo', 'Disble/autoreas-mobile', '--notes', path.join(scratch, 'notes.md'), '--signer-sha256', PINNED],
      { encoding: 'utf8' },
    );
    const manifest = JSON.parse(stdout);
    expect(validateManifest(manifest)).toEqual([]);
    expect(manifest.apkUrl).toBe('https://github.com/Disble/autoreas-mobile/releases/download/v2.9.0/app.apk');
    const signer = execFileSync('node', [ENTRY, 'parse-signers'], { input: `V2 Signer: certificate SHA-256 digest: ${PINNED}\n`, encoding: 'utf8' });
    expect(signer.trim()).toBe(PINNED);
  });

  it('check-monotonic and compare exit non-zero on failure', () => {
    const next = path.join(scratch, 'next.json');
    const previous = path.join(scratch, 'previous.json');
    writeFileSync(next, JSON.stringify(validManifest()));
    writeFileSync(previous, JSON.stringify(validManifest()));
    expect(spawnSync('node', [ENTRY, 'check-monotonic', '--previous', 'none', '--next', next]).status).toBe(0);
    expect(spawnSync('node', [ENTRY, 'check-monotonic', '--previous', previous, '--next', next]).status).toBe(1);
    writeFileSync(previous, JSON.stringify(validManifest({ versionCode: 99 })));
    expect(spawnSync('node', [ENTRY, 'compare', '--expected', next, '--actual', previous]).status).toBe(1);
    expect(spawnSync('node', [ENTRY, 'compare', '--expected', next, '--actual', next]).status).toBe(0);
  });
});
