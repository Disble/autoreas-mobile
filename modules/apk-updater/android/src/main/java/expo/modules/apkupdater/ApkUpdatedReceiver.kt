package expo.modules.apkupdater

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.core.content.pm.PackageInfoCompat

/** Notification channel for the "updated" notice. */
const val UPDATE_CHANNEL_ID = "autoreas-app-update"

private const val UPDATE_NOTIFICATION_ID = 7102

/** Only an install this updater committed earns a notification; adb and dev installs stay silent. */
object UpdateNotificationGuard {
  /** True when the pending versionCode equals the one now installed. */
  fun shouldNotify(pendingInstallVersionCode: Long?, installedVersionCode: Long) =
    pendingInstallVersionCode != null && pendingInstallVersionCode == installedVersionCode
}

/** Posts "Actualizada a la versión X" after `MY_PACKAGE_REPLACED`, when the update came from this updater. */
class ApkUpdatedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    val info = context.packageManager.getPackageInfo(context.packageName, 0)
    handlePackageReplaced(
      context,
      PackageInfoCompat.getLongVersionCode(info),
      info.versionName ?: "",
      context.packageManager.getLaunchIntentForPackage(context.packageName),
    )
  }
}

/**
 * Applies the guard, clears the pending value and posts the notification. Returns true when it was
 * posted. Skips silently when `POST_NOTIFICATIONS` is not granted (API 33+).
 */
internal fun handlePackageReplaced(
  context: Context,
  installedVersionCode: Long,
  versionName: String,
  launchIntent: Intent?,
): Boolean {
  val prefs = UpdaterPrefs(context)
  if (!UpdateNotificationGuard.shouldNotify(prefs.pendingInstallVersionCode, installedVersionCode)) return false
  prefs.pendingInstallVersionCode = null

  val permitted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
    ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
  if (!permitted) return false

  val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
    manager.createNotificationChannel(
      NotificationChannel(UPDATE_CHANNEL_ID, "Actualizaciones", NotificationManager.IMPORTANCE_DEFAULT),
    )
  }

  val builder = NotificationCompat.Builder(context, UPDATE_CHANNEL_ID)
    .setSmallIcon(context.applicationInfo.icon.takeIf { it != 0 } ?: android.R.drawable.stat_sys_download_done)
    .setContentTitle("Autoreas actualizada")
    .setContentText("Actualizada a la versión $versionName")
    .setAutoCancel(true)
  launchIntent?.let {
    builder.setContentIntent(
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT),
    )
  }
  manager.notify(UPDATE_NOTIFICATION_ID, builder.build())
  return true
}
