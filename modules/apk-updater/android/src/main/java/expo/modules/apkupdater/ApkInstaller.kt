package expo.modules.apkupdater

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import java.io.File
import java.io.IOException

/** Commits a verified APK through a `PackageInstaller` session. Blocking: call it off the main thread. */
internal class ApkInstaller(private val context: Context) {
  /** Tagged result for JS; later outcomes arrive through [ApkInstallStatusReceiver]. */
  fun install(path: String, versionCode: Long): Map<String, Any?> {
    val file = File(path)
    val allowedDir = File(context.cacheDir, "apk-updater").canonicalFile
    if (!file.isFile || file.canonicalFile.parentFile != allowedDir) {
      return failed("invalid", "El archivo de actualización no es válido")
    }

    val installer = context.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
      setAppPackageName(context.packageName)
      setSize(file.length())
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        setInstallReason(android.content.pm.PackageManager.INSTALL_REASON_USER)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
      }
    }

    var sessionId = -1
    try {
      sessionId = installer.createSession(params)
      installer.openSession(sessionId).use { session ->
        file.inputStream().use { input ->
          session.openWrite("base.apk", 0, file.length()).use { out ->
            input.copyTo(out)
            session.fsync(out)
          }
        }
        // Stored before the commit: a successful install kills this process before any later write.
        UpdaterPrefs(context).pendingInstallVersionCode = versionCode
        session.commit(statusIntentSender(sessionId))
      }
    } catch (e: IOException) {
      abandon(installer, sessionId, versionCode)
      return failed("storage", e.message ?: "No se pudo preparar la instalación")
    } catch (e: RuntimeException) {
      abandon(installer, sessionId, versionCode)
      return failed("invalid", e.message ?: "No se pudo iniciar la instalación")
    }
    return mapOf("status" to "committed")
  }

  private fun abandon(installer: PackageInstaller, sessionId: Int, versionCode: Long) {
    UpdaterPrefs(context).pendingInstallVersionCode = null
    if (sessionId >= 0) runCatching { installer.abandonSession(sessionId) }
  }

  private fun statusIntentSender(sessionId: Int) =
    PendingIntent.getBroadcast(
      context,
      sessionId,
      Intent(context, ApkInstallStatusReceiver::class.java).setPackage(context.packageName),
      // FLAG_MUTABLE: the installer fills in EXTRA_STATUS and EXTRA_INTENT; the component is explicit.
      PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0,
    ).intentSender

  private fun failed(reason: String, message: String) =
    mapOf("status" to "failed", "reason" to reason, "message" to message)
}
