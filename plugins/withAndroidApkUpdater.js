/** Expo config plugin for the in-app APK updater: permissions and the two manifest receivers. */
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/** Lets the app hand an APK to the system installer through a `PackageInstaller` session. */
const REQUEST_INSTALL_PACKAGES = 'android.permission.REQUEST_INSTALL_PACKAGES';

/** Lets Android install an update of this app without a confirmation when the installer allows it. */
const UPDATE_PACKAGES_WITHOUT_USER_ACTION = 'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION';

/** Receives the `PackageInstaller` session status; must match `ApkInstallStatusReceiver.kt`. */
const INSTALL_STATUS_RECEIVER_NAME = 'expo.modules.apkupdater.ApkInstallStatusReceiver';

/** Posts "Actualizada a la versión X" after an update; must match `ApkUpdatedReceiver.kt`. */
const UPDATED_RECEIVER_NAME = 'expo.modules.apkupdater.ApkUpdatedReceiver';

/** Broadcast Android sends to the app itself right after it was replaced by an update. */
const MY_PACKAGE_REPLACED_ACTION = 'android.intent.action.MY_PACKAGE_REPLACED';

/** Adds one `uses-permission` entry unless the manifest already declares it. */
function ensureUsesPermission(androidManifest, permissionName) {
  const permissions = androidManifest.manifest['uses-permission'] ?? [];
  const alreadyExists = permissions.some(
    (permission) => permission.$?.['android:name'] === permissionName,
  );

  if (!alreadyExists) {
    permissions.push({ $: { 'android:name': permissionName } });
  }

  androidManifest.manifest['uses-permission'] = permissions;
}

/**
 * Declares one non-exported receiver, replacing its previous declaration so a rerun converges on the
 * same element. Without `actions` the receiver carries no intent-filter: it is only reachable through
 * the explicit-component `PendingIntent` the installer fills in.
 */
function ensureReceiver(mainApplication, receiverName, actions = []) {
  const receivers = mainApplication.receiver ?? [];
  const attributes = { 'android:name': receiverName, 'android:exported': 'false' };
  const declaration = { $: attributes };

  if (actions.length > 0) {
    declaration['intent-filter'] = [
      { action: actions.map((action) => ({ $: { 'android:name': action } })) },
    ];
  }

  const index = receivers.findIndex((receiver) => receiver.$?.['android:name'] === receiverName);
  if (index >= 0) {
    receivers[index] = declaration;
  } else {
    receivers.push(declaration);
  }

  mainApplication.receiver = receivers;
}

/**
 * Declares what the native `ApkUpdater` module needs in the app manifest. As with the sync modules,
 * the module's own `AndroidManifest.xml` stays empty and this plugin owns the app-level wiring.
 */
module.exports = function withAndroidApkUpdater(config) {
  return withAndroidManifest(config, (configWithManifest) => {
    const androidManifest = configWithManifest.modResults;
    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);

    ensureUsesPermission(androidManifest, REQUEST_INSTALL_PACKAGES);
    ensureUsesPermission(androidManifest, UPDATE_PACKAGES_WITHOUT_USER_ACTION);
    ensureReceiver(mainApplication, INSTALL_STATUS_RECEIVER_NAME);
    ensureReceiver(mainApplication, UPDATED_RECEIVER_NAME, [MY_PACKAGE_REPLACED_ACTION]);

    return configWithManifest;
  });
};
