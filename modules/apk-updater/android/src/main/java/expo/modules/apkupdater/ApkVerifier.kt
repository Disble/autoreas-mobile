package expo.modules.apkupdater

import java.io.File
import java.io.InputStream
import java.security.MessageDigest

/** Streaming SHA-256 helpers. */
object Hashing {
  /** Lowercase hex of [bytes], no separators. */
  fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

  /** SHA-256 of the whole [stream], read in 64 KiB chunks and closed afterwards. */
  fun sha256Hex(stream: InputStream): String {
    val digest = MessageDigest.getInstance("SHA-256")
    stream.use {
      val buffer = ByteArray(64 * 1024)
      while (true) {
        val read = it.read(buffer)
        if (read < 0) break
        digest.update(buffer, 0, read)
      }
    }
    return hex(digest.digest())
  }
}

/** What the package manager says about an APK on disk. */
data class ArchiveInfo(val packageName: String, val versionCode: Long, val signerSha256: List<String>)

/** The installed app's own identity, the reference the downloaded APK is compared to. */
data class OwnIdentity(val packageName: String, val signerSha256: String?)

/** Reads facts about an APK file; injected so verification is unit-testable. */
interface ApkInspector {
  /** SHA-256 of the file, lowercase hex. */
  fun sha256(file: File): String

  /** Package name, versionCode and signer hashes, or null when the file is not a readable APK. */
  fun readArchive(file: File): ArchiveInfo?
}

/** Why verification failed; [code] is the reason code JS receives. */
enum class VerifyFailure(val code: String, val message: String) {
  SIZE_MISMATCH("size_mismatch", "El archivo descargado no tiene el tamaño esperado"),
  HASH_MISMATCH("hash_mismatch", "El archivo descargado no coincide con la huella publicada"),
  SIGNER_MISMATCH("signer_mismatch", "El archivo descargado no está firmado por el mismo autor que la app instalada"),
  PACKAGE_MISMATCH("package_mismatch", "El archivo descargado pertenece a otra app"),
  VERSION_MISMATCH("version_mismatch", "El archivo descargado no es la versión anunciada"),
}

/** Result of [ApkVerifier.verify]. */
sealed interface VerifyResult {
  /** Every check passed. */
  data object Verified : VerifyResult

  /** The first check that failed. */
  data class Failed(val reason: VerifyFailure) : VerifyResult
}

/** S4 checks, in order: size, SHA-256, signer, package, versionCode. */
object ApkVerifier {
  /** Runs the checks and stops at the first failure. */
  fun verify(file: File, manifest: UpdateManifest, own: OwnIdentity, inspector: ApkInspector): VerifyResult {
    if (file.length() != manifest.apkSize) return VerifyResult.Failed(VerifyFailure.SIZE_MISMATCH)
    if (inspector.sha256(file) != manifest.apkSha256) return VerifyResult.Failed(VerifyFailure.HASH_MISMATCH)

    val archive = inspector.readArchive(file) ?: return VerifyResult.Failed(VerifyFailure.SIGNER_MISMATCH)
    val signer = archive.signerSha256.singleOrNull()
    val signerTrusted = signer != null && signer == own.signerSha256 && signer == manifest.signingCertSha256
    if (!signerTrusted) return VerifyResult.Failed(VerifyFailure.SIGNER_MISMATCH)

    if (archive.packageName != own.packageName) return VerifyResult.Failed(VerifyFailure.PACKAGE_MISMATCH)
    if (archive.versionCode != manifest.versionCode) return VerifyResult.Failed(VerifyFailure.VERSION_MISMATCH)
    return VerifyResult.Verified
  }
}
