package expo.modules.apkupdater

import org.json.JSONException
import org.json.JSONObject

/** The release manifest (`update.json`) once every field rule has passed. */
data class UpdateManifest(
  val versionName: String,
  val versionCode: Long,
  val apkUrl: String,
  val apkSize: Long,
  val apkSha256: String,
  val signingCertSha256: String,
  val minSupportedVersionCode: Long,
  val notes: String,
) {
  /** The shape JS receives and sends back to `downloadAndVerify`. */
  fun toMap(): Map<String, Any?> = mapOf(
    "versionName" to versionName,
    "versionCode" to versionCode,
    "apkUrl" to apkUrl,
    "apkSize" to apkSize,
    "apkSha256" to apkSha256,
    "signingCertSha256" to signingCertSha256,
    "minSupportedVersionCode" to minSupportedVersionCode,
    "notes" to notes,
  )
}

/** Outcome of validating a manifest. */
sealed interface ManifestParseResult {
  /** Every rule passed. */
  data class Valid(val manifest: UpdateManifest) : ManifestParseResult

  /** A rule failed; [message] names it. */
  data class Invalid(val message: String) : ManifestParseResult
}

/** Parses and validates the manifest; pure, so every rule is unit-tested. */
object ManifestParser {
  private val HEX_64 = Regex("^[0-9a-f]{64}$")
  private val ALLOWED_URL_PREFIXES = listOf("https://github.com/", "https://objects.githubusercontent.com/")

  /** Parses JSON text; anything that is not a JSON object is invalid. */
  fun parse(json: String): ManifestParseResult {
    val root = try {
      JSONObject(json)
    } catch (_: JSONException) {
      return ManifestParseResult.Invalid("update.json no es un objeto JSON")
    }
    val fields = root.keys().asSequence().associateWith { root.opt(it) }
    return fromMap(fields)
  }

  /** Validates a field map, from JSON or from the object JS sends back. */
  fun fromMap(fields: Map<String, Any?>): ManifestParseResult {
    val versionName = (fields["versionName"] as? String)?.takeIf { it.isNotEmpty() }
      ?: return invalid("versionName")
    val versionCode = integer(fields["versionCode"])?.takeIf { it > 0 } ?: return invalid("versionCode")
    val apkUrl = (fields["apkUrl"] as? String)?.takeIf(::isAllowedUrl) ?: return invalid("apkUrl")
    val apkSize = integer(fields["apkSize"])?.takeIf { it > 0 } ?: return invalid("apkSize")
    val apkSha256 = hex(fields["apkSha256"]) ?: return invalid("apkSha256")
    val signingCertSha256 = hex(fields["signingCertSha256"]) ?: return invalid("signingCertSha256")
    val minSupported = integer(fields["minSupportedVersionCode"])?.takeIf { it >= 0 }
      ?: return invalid("minSupportedVersionCode")
    val notes = fields["notes"] as? String ?: return invalid("notes")
    return ManifestParseResult.Valid(
      UpdateManifest(versionName, versionCode, apkUrl, apkSize, apkSha256, signingCertSha256, minSupported, notes),
    )
  }

  private fun invalid(field: String) = ManifestParseResult.Invalid("update.json: campo \"$field\" inválido")

  private fun isAllowedUrl(url: String) = ALLOWED_URL_PREFIXES.any(url::startsWith) && !url.contains("/latest/")

  private fun hex(value: Any?): String? = (value as? String)?.takeIf { HEX_64.matches(it) }

  /** A whole number; JS sends every number as a double, so 290.0 counts and 1.5 does not. */
  private fun integer(value: Any?): Long? {
    val number = value as? Number ?: return null
    val asDouble = number.toDouble()
    if (asDouble.isNaN() || asDouble.isInfinite() || asDouble != Math.floor(asDouble)) return null
    return number.toLong()
  }
}
