package expo.modules.apkupdater

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Manifest validation (S2): the happy path passes and every field rule rejects. */
@RunWith(RobolectricTestRunner::class)
class UpdateManifestTest {
  private val sha = "a".repeat(64)

  private fun fields(): MutableMap<String, Any?> = mutableMapOf(
    "versionName" to "2.9.0",
    "versionCode" to 290,
    "apkUrl" to "https://github.com/Disble/autoreas-mobile/releases/download/v2.9.0/app.apk",
    "apkSize" to 1_000_000,
    "apkSha256" to sha,
    "signingCertSha256" to sha,
    "minSupportedVersionCode" to 0,
    "notes" to "",
  )

  private fun invalid(mutate: MutableMap<String, Any?>.() -> Unit) {
    val result = ManifestParser.fromMap(fields().apply(mutate))
    assertTrue("expected Invalid but was $result", result is ManifestParseResult.Invalid)
  }

  @Test
  fun `a valid manifest passes and round-trips to a map`() {
    val result = ManifestParser.fromMap(fields()) as ManifestParseResult.Valid
    assertEquals(290L, result.manifest.versionCode)
    assertEquals(1_000_000L, result.manifest.apkSize)
    assertEquals("2.9.0", result.manifest.toMap()["versionName"])
  }

  @Test
  fun `numbers sent from JS as doubles are accepted when whole`() {
    val result = ManifestParser.fromMap(fields().apply { put("versionCode", 290.0) })
    assertTrue(result is ManifestParseResult.Valid)
  }

  @Test
  fun `objects hosted on objects githubusercontent are accepted`() {
    val result = ManifestParser.fromMap(fields().apply { put("apkUrl", "https://objects.githubusercontent.com/x/app.apk") })
    assertTrue(result is ManifestParseResult.Valid)
  }

  @Test
  fun `parse reads JSON text`() {
    val json = """{"versionName":"2.9.0","versionCode":290,"apkUrl":"https://github.com/a/b/releases/download/v1/x.apk",
      "apkSize":5,"apkSha256":"$sha","signingCertSha256":"$sha","minSupportedVersionCode":3,"notes":"n"}"""
    val result = ManifestParser.parse(json) as ManifestParseResult.Valid
    assertEquals(3L, result.manifest.minSupportedVersionCode)
    assertEquals("n", result.manifest.notes)
  }

  @Test
  fun `parse rejects text that is not a JSON object`() {
    assertTrue(ManifestParser.parse("not json") is ManifestParseResult.Invalid)
    assertTrue(ManifestParser.parse("[1]") is ManifestParseResult.Invalid)
  }

  @Test fun `rejects an empty versionName`() = invalid { put("versionName", "") }
  @Test fun `rejects a missing versionName`() = invalid { remove("versionName") }
  @Test fun `rejects a zero versionCode`() = invalid { put("versionCode", 0) }
  @Test fun `rejects a fractional versionCode`() = invalid { put("versionCode", 1.5) }
  @Test fun `rejects a string versionCode`() = invalid { put("versionCode", "290") }
  @Test fun `rejects an apkUrl containing latest`() =
    invalid { put("apkUrl", "https://github.com/Disble/autoreas-mobile/releases/latest/download/app.apk") }
  @Test fun `rejects a non GitHub host`() = invalid { put("apkUrl", "https://evil.example.com/app.apk") }
  @Test fun `rejects a lookalike host`() = invalid { put("apkUrl", "https://github.com.evil.example/app.apk") }
  @Test fun `rejects plain http`() = invalid { put("apkUrl", "http://github.com/a/app.apk") }
  @Test fun `rejects a zero apkSize`() = invalid { put("apkSize", 0) }
  @Test fun `rejects a missing apkSize`() = invalid { remove("apkSize") }
  @Test fun `rejects bad hex in apkSha256`() = invalid { put("apkSha256", "z".repeat(64)) }
  @Test fun `rejects uppercase hex`() = invalid { put("signingCertSha256", "A".repeat(64)) }
  @Test fun `rejects a short signingCertSha256`() = invalid { put("signingCertSha256", "ab") }
  @Test fun `rejects a negative minSupportedVersionCode`() = invalid { put("minSupportedVersionCode", -1) }
  @Test fun `rejects non string notes`() = invalid { put("notes", 5) }
}
