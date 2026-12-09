package expo.modules.apkupdater

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build

/** Bridge between the manifest receiver and the live module instance, which may not exist. */
object InstallStatusBus {
  /** Set by the module in `OnCreate`, cleared in `OnDestroy`. */
  @Volatile
  var listener: ((InstallEvent) -> Unit)? = null
}

/**
 * Receives the `PackageInstaller` session status. On `STATUS_PENDING_USER_ACTION` it launches the
 * system confirmation itself, so that works with the module gone; every status is then forwarded
 * to the module through [InstallStatusBus] when one is alive.
 */
class ApkInstallStatusReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)

    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
      confirmationIntent(intent)?.let { context.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    } else if (status != PackageInstaller.STATUS_SUCCESS) {
      UpdaterPrefs(context).pendingInstallVersionCode = null
    }

    InstallStatusMapper.map(status, message)?.let { InstallStatusBus.listener?.invoke(it) }
  }

  @Suppress("DEPRECATION")
  private fun confirmationIntent(intent: Intent): Intent? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
    } else {
      intent.getParcelableExtra(Intent.EXTRA_INTENT)
    }
}
