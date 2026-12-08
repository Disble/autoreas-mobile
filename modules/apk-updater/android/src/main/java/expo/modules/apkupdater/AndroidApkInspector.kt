package expo.modules.apkupdater

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.pm.PackageInfoCompat
import java.io.File
import java.security.MessageDigest

/** Reads APK facts from the real `PackageManager`. */
internal class AndroidApkInspector(private val context: Context) : ApkInspector {
  override fun sha256(file: File): String = Hashing.sha256Hex(file.inputStream())

  override fun readArchive(file: File): ArchiveInfo? {
    val info = archiveInfo(file.absolutePath) ?: return null
    return ArchiveInfo(info.packageName, PackageInfoCompat.getLongVersionCode(info), signers(info))
  }

  /** The installed app's own package, versionName, versionCode and signer. */
  fun installed(): InstalledInfo? = try {
    val info = context.packageManager.getPackageInfo(context.packageName, signatureFlag())
    InstalledInfo(
      info.packageName,
      info.versionName ?: "",
      PackageInfoCompat.getLongVersionCode(info),
      signers(info).singleOrNull(),
    )
  } catch (_: PackageManager.NameNotFoundException) {
    null
  }

  @Suppress("DEPRECATION")
  private fun archiveInfo(path: String): PackageInfo? =
    context.packageManager.getPackageArchiveInfo(path, signatureFlag())?.also {
      // Without this, getPackageArchiveInfo leaves the signing data unresolved on some builds.
      it.applicationInfo?.sourceDir = path
      it.applicationInfo?.publicSourceDir = path
    }

  // minSdk is below 28 (Expo default), so the pre-P signature API is still needed.
  @Suppress("DEPRECATION")
  private fun signatureFlag(): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

  @Suppress("DEPRECATION")
  private fun signers(info: PackageInfo): List<String> {
    val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      info.signingInfo?.apkContentsSigners
    } else {
      info.signatures
    }
    return signatures.orEmpty().map { Hashing.hex(MessageDigest.getInstance("SHA-256").digest(it.toByteArray())) }
  }
}

/** Identity of the installed app. */
internal data class InstalledInfo(
  val packageName: String,
  val versionName: String,
  val versionCode: Long,
  val signerSha256: String?,
)
