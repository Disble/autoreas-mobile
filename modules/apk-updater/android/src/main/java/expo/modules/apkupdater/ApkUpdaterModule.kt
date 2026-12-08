package expo.modules.apkupdater

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Native half of the store-free updater: manifest fetch, resumable download, verification and the
 * `PackageInstaller` session. Every result is a tagged map; nothing throws to JS except
 * programmer errors. Network and file work runs on Expo's default AsyncFunction queue, never on
 * the main thread. The decisions live in small pure files (manifest, rollback, resume, verifier,
 * status mapper) so they are unit-tested without this adapter.
 */
class ApkUpdaterModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context is not available")

  override fun definition() = ModuleDefinition {
    Name("ApkUpdater")

    Events(EVENT_DOWNLOAD_PROGRESS, EVENT_INSTALL_STATUS)

    OnCreate {
      InstallStatusBus.listener = { event ->
        runCatching { sendEvent(EVENT_INSTALL_STATUS, event.toMap()) }
      }
    }

    OnDestroy {
      InstallStatusBus.listener = null
    }

    Function("getInstalledVersion") {
      val installed = AndroidApkInspector(context).installed()
      mapOf(
        "packageName" to (installed?.packageName ?: context.packageName),
        "versionName" to (installed?.versionName ?: ""),
        "versionCode" to (installed?.versionCode ?: 0L),
        "signingCertSha256" to installed?.signerSha256,
      )
    }

    Function("getUpdaterState") {
      val prefs = UpdaterPrefs(context)
      mapOf("lastCheckAt" to prefs.lastCheckAt, "highestVersionCodeSeen" to prefs.highestVersionCodeSeen)
    }

    Function("recordCheck") { atMs: Double ->
      UpdaterPrefs(context).lastCheckAt = atMs.toLong()
    }

    AsyncFunction("fetchManifest") { url: String ->
      ManifestFetcher(context).fetch(url)
    }

    Function("canRequestPackageInstalls") {
      // API 26+; below it, "unknown sources" is one global setting the app cannot query.
      Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()
    }

    AsyncFunction("openInstallPermissionSettings") {
      val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    AsyncFunction("downloadAndVerify") { raw: Map<String, Any?> ->
      when (val parsed = ManifestParser.fromMap(raw)) {
        is ManifestParseResult.Invalid ->
          mapOf("status" to "failed", "reason" to "version_mismatch", "message" to parsed.message)
        is ManifestParseResult.Valid ->
          ApkDownloader(context, AndroidApkInspector(context)) { downloaded, total ->
            runCatching {
              sendEvent(EVENT_DOWNLOAD_PROGRESS, mapOf("downloadedBytes" to downloaded, "totalBytes" to total))
            }
          }.downloadAndVerify(parsed.manifest)
      }
    }

    AsyncFunction("install") { path: String, versionCode: Double ->
      ApkInstaller(context).install(path, versionCode.toLong())
    }
  }

  private companion object {
    const val EVENT_DOWNLOAD_PROGRESS = "onDownloadProgress"
    const val EVENT_INSTALL_STATUS = "onInstallStatus"
  }
}
