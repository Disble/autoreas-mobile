/**
 * Tests for `plugins/withAndroidApkUpdater.js`: the config plugin that declares the two updater
 * permissions and both non-exported receivers. `expo/config-plugins` is mocked at the module
 * boundary, as in `with-android-foreground-sync.test.ts`, so the plugin's own logic runs against a
 * fake, already-parsed manifest.
 */

import withAndroidApkUpdater from '../../plugins/withAndroidApkUpdater';

jest.mock('expo/config-plugins', () => ({
  AndroidConfig: {
    Manifest: {
      getMainApplicationOrThrow: jest.fn(
        (androidManifest: { manifest: { application: unknown[] } }) =>
          androidManifest.manifest.application[0],
      ),
    },
  },
  withAndroidManifest: jest.fn(
    (config: FakeExpoConfig, action: (configWithManifest: unknown) => unknown) =>
      action({ ...config, modResults: config.androidManifest }),
  ),
}));

/** xml2js-shaped manifest element: `$` holds XML attributes, other keys hold nested arrays. */
interface ManifestElement {
  $?: Record<string, string>;
  'intent-filter'?: { action: { $: { 'android:name': string } }[] }[];
  receiver?: ManifestElement[];
}

/** Minimal fake parsed `AndroidManifest.xml`. */
interface FakeAndroidManifest {
  manifest: {
    'uses-permission': ManifestElement[];
    application: ManifestElement[];
  };
}

/** Minimal fake Expo config carrying the manifest the mocked dispatcher projects into `modResults`. */
interface FakeExpoConfig {
  androidManifest: FakeAndroidManifest;
}

/** Permission the installer session needs. */
const REQUEST_INSTALL_PACKAGES = 'android.permission.REQUEST_INSTALL_PACKAGES';
/** Permission that lets an update of this app skip the confirmation. */
const UPDATE_PACKAGES_WITHOUT_USER_ACTION = 'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION';
/** Receiver of the installer session status. */
const INSTALL_STATUS_RECEIVER = 'expo.modules.apkupdater.ApkInstallStatusReceiver';
/** Receiver that posts the post-update notification. */
const UPDATED_RECEIVER = 'expo.modules.apkupdater.ApkUpdatedReceiver';

/** Builds a fake config with an empty manifest and one bare application element. */
function createFakeConfig(): FakeExpoConfig {
  return {
    androidManifest: {
      manifest: {
        'uses-permission': [],
        application: [{ $: { 'android:name': '.MainApplication' } }],
      },
    },
  };
}

/** Runs the plugin and returns the resulting manifest. */
function applyPlugin(config: FakeExpoConfig): FakeAndroidManifest {
  withAndroidApkUpdater(config as never);
  return config.androidManifest;
}

/** Names of the declared permissions. */
function permissionNames(manifest: FakeAndroidManifest): string[] {
  return manifest.manifest['uses-permission'].map((permission) => permission.$?.['android:name'] ?? '');
}

/** Finds a receiver by class name. */
function findReceiver(manifest: FakeAndroidManifest, name: string): ManifestElement[] {
  return (manifest.manifest.application[0].receiver ?? []).filter(
    (receiver) => receiver.$?.['android:name'] === name,
  );
}

describe('withAndroidApkUpdater', () => {
  it('declares both permissions', () => {
    const names = permissionNames(applyPlugin(createFakeConfig()));

    expect(names).toContain(REQUEST_INSTALL_PACKAGES);
    expect(names).toContain(UPDATE_PACKAGES_WITHOUT_USER_ACTION);
  });

  it('declares the install status receiver non-exported and without an intent filter', () => {
    const [receiver] = findReceiver(applyPlugin(createFakeConfig()), INSTALL_STATUS_RECEIVER);

    expect(receiver.$?.['android:exported']).toBe('false');
    expect(receiver['intent-filter']).toBeUndefined();
  });

  it('declares the updated receiver non-exported and listening for MY_PACKAGE_REPLACED only', () => {
    const [receiver] = findReceiver(applyPlugin(createFakeConfig()), UPDATED_RECEIVER);

    expect(receiver.$?.['android:exported']).toBe('false');
    expect(receiver['intent-filter']).toEqual([
      { action: [{ $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } }] },
    ]);
  });

  it('is idempotent: a second run adds no permission and no receiver', () => {
    const config = createFakeConfig();
    applyPlugin(config);
    const afterFirst = JSON.stringify(config.androidManifest);

    applyPlugin(config);

    expect(JSON.stringify(config.androidManifest)).toBe(afterFirst);
    expect(permissionNames(config.androidManifest).filter((n) => n === REQUEST_INSTALL_PACKAGES)).toHaveLength(1);
    expect(findReceiver(config.androidManifest, UPDATED_RECEIVER)).toHaveLength(1);
    expect(findReceiver(config.androidManifest, INSTALL_STATUS_RECEIVER)).toHaveLength(1);
  });

  it('keeps permissions and receivers it does not own', () => {
    const config = createFakeConfig();
    config.androidManifest.manifest['uses-permission'].push({ $: { 'android:name': 'android.permission.WAKE_LOCK' } });
    config.androidManifest.manifest.application[0].receiver = [{ $: { 'android:name': 'other.Receiver' } }];

    const manifest = applyPlugin(config);

    expect(permissionNames(manifest)).toContain('android.permission.WAKE_LOCK');
    expect(findReceiver(manifest, 'other.Receiver')).toHaveLength(1);
  });

  it('repairs a stale receiver declaration instead of duplicating it', () => {
    const config = createFakeConfig();
    config.androidManifest.manifest.application[0].receiver = [
      { $: { 'android:name': UPDATED_RECEIVER, 'android:exported': 'true' } },
    ];

    const [receiver] = findReceiver(applyPlugin(config), UPDATED_RECEIVER);

    expect(receiver.$?.['android:exported']).toBe('false');
    expect(receiver['intent-filter']).toHaveLength(1);
  });
});
