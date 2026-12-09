package expo.modules.apkupdater

import android.content.pm.PackageInstaller

/** An `onInstallStatus` event: [status] is `pending_user_action` or `failure`. */
data class InstallEvent(val status: String, val reason: String?, val message: String?) {
  /** The payload JS receives; null fields are left out. */
  fun toMap(): Map<String, Any?> =
    buildMap {
      put("status", status)
      reason?.let { put("reason", it) }
      message?.let { put("message", it) }
    }
}

/** Maps `PackageInstaller.STATUS_*` codes to the contract's events. */
object InstallStatusMapper {
  // PackageInstaller.STATUS_FAILURE_TIMEOUT (API 34) is not referenced: it falls to "unknown".

  /** Null for success: the process is replaced, so no event is sent. */
  fun map(status: Int, message: String?): InstallEvent? = when (status) {
    PackageInstaller.STATUS_SUCCESS -> null
    PackageInstaller.STATUS_PENDING_USER_ACTION -> InstallEvent("pending_user_action", null, message)
    PackageInstaller.STATUS_FAILURE_BLOCKED -> failure("blocked", message)
    PackageInstaller.STATUS_FAILURE_CONFLICT -> failure("conflict", message)
    PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> failure("incompatible", message)
    PackageInstaller.STATUS_FAILURE_STORAGE -> failure("storage", message)
    PackageInstaller.STATUS_FAILURE_ABORTED -> failure("aborted", message)
    PackageInstaller.STATUS_FAILURE_INVALID -> failure("invalid", message)
    else -> failure("unknown", message)
  }

  private fun failure(reason: String, message: String?) = InstallEvent("failure", reason, message)
}
