package expo.modules.apkupdater

import android.content.Context
import java.io.IOException

/** Downloads and validates `update.json`, then applies the never-backwards rule. */
internal class ManifestFetcher(context: Context) {
  private val prefs = UpdaterPrefs(context)

  /** Tagged result for JS; never throws. */
  fun fetch(url: String): Map<String, Any?> {
    val text = try {
      val connection = HttpFetch.open(url, null)
      try {
        when (val code = connection.responseCode) {
          200 -> connection.inputStream.use { BoundedRead.utf8OrNull(it, MAX_MANIFEST_BYTES) }
            ?: return error("invalid", "El archivo de actualización es demasiado grande")
          404 -> return mapOf("status" to "not_found")
          else -> return error("network", "El servidor respondió $code")
        }
      } finally {
        connection.disconnect()
      }
    } catch (e: IOException) {
      return error("network", e.message ?: "Sin conexión")
    }

    val manifest = when (val parsed = ManifestParser.parse(text)) {
      is ManifestParseResult.Valid -> parsed.manifest
      is ManifestParseResult.Invalid -> return error("invalid", parsed.message)
    }

    return when (val decision = RollbackPolicy.evaluate(prefs.highestVersionCodeSeen, manifest.versionCode)) {
      RollbackDecision.Rollback -> error("rollback", "La versión publicada es anterior a una ya vista")
      is RollbackDecision.Accept -> {
        prefs.highestVersionCodeSeen = decision.highestSeen
        mapOf("status" to "ok", "manifest" to manifest.toMap())
      }
    }
  }

  private fun error(reason: String, message: String) =
    mapOf("status" to "error", "reason" to reason, "message" to message)

  private companion object {
    const val MAX_MANIFEST_BYTES = 64 * 1024
  }
}
