package expo.modules.apkupdater

import android.content.Context
import android.content.SharedPreferences

/** The updater's persisted state, in the `apk_updater` SharedPreferences. */
class UpdaterPrefs(context: Context) {
  private val prefs: SharedPreferences = context.getSharedPreferences(FILE_NAME, Context.MODE_PRIVATE)

  /** Epoch ms of the last check, or null when the app never checked. */
  var lastCheckAt: Long?
    get() = getOrNull(KEY_LAST_CHECK_AT)
    set(value) = putOrRemove(KEY_LAST_CHECK_AT, value)

  /** Highest manifest versionCode ever seen; 0 when none. */
  var highestVersionCodeSeen: Long
    get() = prefs.getLong(KEY_HIGHEST_SEEN, 0L)
    set(value) = prefs.edit().putLong(KEY_HIGHEST_SEEN, value).apply()

  /** versionCode of the install committed and not yet confirmed by `MY_PACKAGE_REPLACED`. */
  var pendingInstallVersionCode: Long?
    get() = getOrNull(KEY_PENDING_INSTALL)
    set(value) = putOrRemove(KEY_PENDING_INSTALL, value)

  private fun getOrNull(key: String): Long? = if (prefs.contains(key)) prefs.getLong(key, 0L) else null

  private fun putOrRemove(key: String, value: Long?) {
    val editor = prefs.edit()
    if (value == null) editor.remove(key) else editor.putLong(key, value)
    // commit, not apply: the install kills the process, and the value must already be on disk.
    editor.commit()
  }

  companion object {
    /** SharedPreferences file name. */
    const val FILE_NAME = "apk_updater"
    private const val KEY_LAST_CHECK_AT = "lastCheckAt"
    private const val KEY_HIGHEST_SEEN = "highestVersionCodeSeen"
    private const val KEY_PENDING_INSTALL = "pendingInstallVersionCode"
  }
}
