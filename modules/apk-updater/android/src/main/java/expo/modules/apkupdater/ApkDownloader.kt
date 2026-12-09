package expo.modules.apkupdater

import android.content.Context
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile

/** Downloads the APK with resume, then runs [ApkVerifier]. All blocking: call it off the main thread. */
internal class ApkDownloader(
  private val context: Context,
  private val inspector: AndroidApkInspector,
  private val onProgress: (downloadedBytes: Long, totalBytes: Long) -> Unit,
) {
  /** Tagged result for JS; never throws. */
  fun downloadAndVerify(manifest: UpdateManifest): Map<String, Any?> {
    val dir = File(context.cacheDir, "apk-updater").apply { mkdirs() }
    dir.listFiles()?.map { it.name }?.let { names ->
      DownloadPolicy.staleFiles(names, manifest.versionCode).forEach { File(dir, it).delete() }
    }

    val apk = File(dir, DownloadPolicy.apkName(manifest.versionCode))
    val part = File(dir, DownloadPolicy.partName(manifest.versionCode))

    if (!apk.exists()) {
      if (!DownloadPolicy.hasEnoughSpace(dir.usableSpace, manifest.apkSize)) {
        return failed("storage", "No hay espacio suficiente para descargar la actualización")
      }
      when (val outcome = download(manifest, part)) {
        is Outcome.Failure -> return failed(outcome.reason, outcome.message)
        Outcome.Done -> Unit
      }
      if (part.length() != manifest.apkSize) {
        part.delete()
        return failed("size_mismatch", VerifyFailure.SIZE_MISMATCH.message)
      }
      if (!part.renameTo(apk)) return failed("storage", "No se pudo guardar la actualización")
    }

    val installed = inspector.installed() ?: return failed("package_mismatch", "No se pudo leer la app instalada")
    return when (val result = ApkVerifier.verify(apk, manifest, OwnIdentity(installed.packageName, installed.signerSha256), inspector)) {
      VerifyResult.Verified -> mapOf("status" to "verified", "path" to apk.absolutePath)
      is VerifyResult.Failed -> {
        apk.delete()
        failed(result.reason.code, result.reason.message)
      }
    }
  }

  private sealed interface Outcome {
    data object Done : Outcome
    data class Failure(val reason: String, val message: String) : Outcome
  }

  private fun download(manifest: UpdateManifest, part: File): Outcome {
    var discardedOnce = false
    while (true) {
      val plan = DownloadResume.plan(if (part.exists()) part.length() else 0, manifest.apkSize)
      val fetch = when (plan) {
        ResumePlan.AlreadyComplete -> return Outcome.Done
        is ResumePlan.Fetch -> plan
      }
      if (fetch.discardPart) part.delete()

      val connection = try {
        HttpFetch.open(manifest.apkUrl, fetch.rangeHeader)
      } catch (e: IOException) {
        return Outcome.Failure("network", e.message ?: "Sin conexión")
      }

      try {
        val action = DownloadResume.interpret(connection.responseCode, fetch.offset, connection.getHeaderField("Content-Range"))
        when (action) {
          ResponseAction.Fail -> return Outcome.Failure("network", "El servidor respondió ${connection.responseCode}")
          ResponseAction.DiscardAndRetry -> {
            if (discardedOnce) return Outcome.Failure("network", "El servidor no admite reanudar la descarga")
            discardedOnce = true
            part.delete()
            continue
          }
          ResponseAction.Overwrite, ResponseAction.Append -> {
            val offset = if (action == ResponseAction.Append) fetch.offset else 0L
            return copy(connection.inputStream, part, offset, manifest.apkSize)
          }
        }
      } catch (e: IOException) {
        return Outcome.Failure("network", e.message ?: "Sin conexión")
      } finally {
        connection.disconnect()
      }
    }
  }

  /** Copies the body to [part] from [offset]; a read error keeps the part for the next resume. */
  private fun copy(input: java.io.InputStream, part: File, offset: Long, total: Long): Outcome {
    val throttle = ProgressThrottle(PROGRESS_INTERVAL_MS) { System.currentTimeMillis() }
    val buffer = ByteArray(64 * 1024)
    var downloaded = offset
    try {
      RandomAccessFile(part, "rw").use { out ->
        out.setLength(offset)
        out.seek(offset)
        onProgress(downloaded, total)
        while (true) {
          val read = try {
            input.read(buffer)
          } catch (e: IOException) {
            return Outcome.Failure("network", e.message ?: "Se cortó la conexión")
          }
          if (read < 0) break
          out.write(buffer, 0, read)
          downloaded += read
          if (throttle.shouldEmit(downloaded, total)) onProgress(downloaded, total)
        }
      }
    } catch (e: IOException) {
      return Outcome.Failure("storage", e.message ?: "No se pudo escribir el archivo")
    }
    return Outcome.Done
  }

  private fun failed(reason: String, message: String) =
    mapOf("status" to "failed", "reason" to reason, "message" to message)

  private companion object {
    const val PROGRESS_INTERVAL_MS = 250L
  }
}
