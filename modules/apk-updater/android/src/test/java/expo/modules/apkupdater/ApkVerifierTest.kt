package expo.modules.apkupdater

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** S4 checks and their order: size, SHA-256, signer, package, versionCode. */
class ApkVerifierTest {
  @get:Rule val tmp = TemporaryFolder()

  private val ownSigner = "b".repeat(64)
  private val own = OwnIdentity("com.disble.autoreasmobile", ownSigner)
  private val hash = "c".repeat(64)

  private class FakeInspector(
    var hash: String,
    var archive: ArchiveInfo?,
    val calls: MutableList<String> = mutableListOf(),
  ) : ApkInspector {
    override fun sha256(file: File): String { calls += "sha"; return hash }
    override fun readArchive(file: File): ArchiveInfo? { calls += "archive"; return archive }
  }

  private fun manifest(size: Long) = UpdateManifest(
    "2.9.0", 290, "https://github.com/a/b/x.apk", size, hash, ownSigner, 0, "",
  )

  private fun goodArchive() = ArchiveInfo("com.disble.autoreasmobile", 290, listOf(ownSigner))

  private fun apk(size: Int) = tmp.newFile().apply { writeBytes(ByteArray(size)) }

  private fun failure(result: VerifyResult): VerifyFailure = (result as VerifyResult.Failed).reason

  @Test
  fun `a good APK verifies`() {
    val inspector = FakeInspector(hash, goodArchive())
    assertEquals(VerifyResult.Verified, ApkVerifier.verify(apk(10), manifest(10), own, inspector))
    assertEquals(listOf("sha", "archive"), inspector.calls)
  }

  @Test
  fun `a size mismatch is reported before the hash is even computed`() {
    val inspector = FakeInspector("0".repeat(64), null)
    assertEquals(VerifyFailure.SIZE_MISMATCH, failure(ApkVerifier.verify(apk(9), manifest(10), own, inspector)))
    assertTrue(inspector.calls.isEmpty())
  }

  @Test
  fun `a hash mismatch is reported before the signer is read`() {
    val inspector = FakeInspector("0".repeat(64), goodArchive())
    assertEquals(VerifyFailure.HASH_MISMATCH, failure(ApkVerifier.verify(apk(10), manifest(10), own, inspector)))
    assertEquals(listOf("sha"), inspector.calls)
  }

  @Test
  fun `an unreadable archive is a signer mismatch`() {
    assertEquals(VerifyFailure.SIGNER_MISMATCH, failure(ApkVerifier.verify(apk(10), manifest(10), own, FakeInspector(hash, null))))
  }

  @Test
  fun `zero or several signers are a signer mismatch`() {
    val none = goodArchive().copy(signerSha256 = emptyList())
    val two = goodArchive().copy(signerSha256 = listOf(ownSigner, ownSigner))
    assertEquals(VerifyFailure.SIGNER_MISMATCH, failure(ApkVerifier.verify(apk(10), manifest(10), own, FakeInspector(hash, none))))
    assertEquals(VerifyFailure.SIGNER_MISMATCH, failure(ApkVerifier.verify(apk(10), manifest(10), own, FakeInspector(hash, two))))
  }

  @Test
  fun `a signer different from the installed app is a signer mismatch`() {
    val foreign = goodArchive().copy(signerSha256 = listOf("d".repeat(64)))
    val m = manifest(10).copy(signingCertSha256 = "d".repeat(64))
    assertEquals(VerifyFailure.SIGNER_MISMATCH, failure(ApkVerifier.verify(apk(10), m, own, FakeInspector(hash, foreign))))
  }

  @Test
  fun `a signer different from the manifest is a signer mismatch`() {
    val m = manifest(10).copy(signingCertSha256 = "e".repeat(64))
    assertEquals(VerifyFailure.SIGNER_MISMATCH, failure(ApkVerifier.verify(apk(10), m, own, FakeInspector(hash, goodArchive()))))
  }

  @Test
  fun `an unreadable own signer is a signer mismatch`() {
    val result = ApkVerifier.verify(apk(10), manifest(10), OwnIdentity(own.packageName, null), FakeInspector(hash, goodArchive()))
    assertEquals(VerifyFailure.SIGNER_MISMATCH, failure(result))
  }

  @Test
  fun `a different package is reported after the signer passes`() {
    val other = goodArchive().copy(packageName = "com.other")
    assertEquals(VerifyFailure.PACKAGE_MISMATCH, failure(ApkVerifier.verify(apk(10), manifest(10), own, FakeInspector(hash, other))))
  }

  @Test
  fun `a different versionCode is the last check`() {
    val other = goodArchive().copy(versionCode = 289)
    assertEquals(VerifyFailure.VERSION_MISMATCH, failure(ApkVerifier.verify(apk(10), manifest(10), own, FakeInspector(hash, other))))
  }

  @Test
  fun `failure codes match the JS contract`() {
    assertEquals(
      listOf("size_mismatch", "hash_mismatch", "signer_mismatch", "package_mismatch", "version_mismatch"),
      VerifyFailure.values().map { it.code },
    )
  }

  @Test
  fun `sha256 streams a known vector`() {
    val digest = Hashing.sha256Hex("abc".byteInputStream())
    assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", digest)
  }
}
