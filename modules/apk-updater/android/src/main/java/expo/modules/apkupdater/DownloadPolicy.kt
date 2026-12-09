package expo.modules.apkupdater

import java.net.URI
import java.net.URISyntaxException
import java.net.URL

/** What to do before opening the connection. */
sealed interface ResumePlan {
  /** The part file already holds every byte. */
  data object AlreadyComplete : ResumePlan

  /** Fetch from [offset]; [rangeHeader] is null for a fresh download; [discardPart] deletes the old part first. */
  data class Fetch(val offset: Long, val rangeHeader: String?, val discardPart: Boolean) : ResumePlan
}

/** What to do with the server's answer. */
enum class ResponseAction {
  /** Keep the part file and append the body. */
  Append,

  /** The server sent the whole file again: overwrite the part file. */
  Overwrite,

  /** The part cannot be trusted: delete it and request again from zero. */
  DiscardAndRetry,

  /** Give up with a network failure. */
  Fail,
}

/** HTTP Range resume rules (S4). */
object DownloadResume {
  /** Plans the request from the size of the existing `.part` file. */
  fun plan(partSize: Long, totalSize: Long): ResumePlan = when {
    partSize <= 0 -> ResumePlan.Fetch(0, null, discardPart = false)
    partSize == totalSize -> ResumePlan.AlreadyComplete
    partSize > totalSize -> ResumePlan.Fetch(0, null, discardPart = true)
    else -> ResumePlan.Fetch(partSize, "bytes=$partSize-", discardPart = false)
  }

  /** Reads the status and `Content-Range` of the answer to a request that started at [offset]. */
  fun interpret(code: Int, offset: Long, contentRange: String?): ResponseAction = when {
    code == 200 -> ResponseAction.Overwrite
    code == 206 && offset > 0 ->
      if (contentRange?.startsWith("bytes $offset-") == true) ResponseAction.Append else ResponseAction.DiscardAndRetry
    code == 416 && offset > 0 -> ResponseAction.DiscardAndRetry
    else -> ResponseAction.Fail
  }
}

/** Lets a progress event through at most once per [minIntervalMs], and always the last one. */
class ProgressThrottle(private val minIntervalMs: Long, private val clock: () -> Long) {
  private var lastEmitAt: Long? = null

  /** True when the caller should emit an event for this chunk. */
  fun shouldEmit(downloaded: Long, total: Long): Boolean {
    val now = clock()
    val last = lastEmitAt
    val due = last == null || now - last >= minIntervalMs || downloaded >= total
    if (due) lastEmitAt = now
    return due
  }
}

/** File naming, free-space and clean-up rules of the download directory. */
object DownloadPolicy {
  /** Name of the complete file for [versionCode]. */
  fun apkName(versionCode: Long) = "$versionCode.apk"

  /** Name of the in-progress file for [versionCode]. */
  fun partName(versionCode: Long) = "$versionCode.apk.part"

  /** The download needs room for the part, the final file and the installer's copy. */
  fun hasEnoughSpace(usableBytes: Long, apkSize: Long) = usableBytes >= apkSize * 3

  /** Names that do not belong to [versionCode], to delete before downloading. */
  fun staleFiles(names: List<String>, versionCode: Long) =
    names.filter { it != apkName(versionCode) && it != partName(versionCode) }
}

/** Redirect handling for GitHub's `releases/latest/download` hops, done by hand and capped. */
object HttpRedirects {
  /** Most hops followed before giving up. */
  const val MAX_REDIRECTS = 5

  /** True for the status codes that carry a `Location`. */
  fun isRedirect(code: Int) = code in setOf(301, 302, 303, 307, 308)

  /** The next URL, or null when [code] is no redirect, [location] is missing or unusable, or it is not https. */
  fun next(current: URL, code: Int, location: String?): URL? {
    if (!isRedirect(code) || location == null) return null
    val resolved = try {
      current.toURI().resolve(URI(location)).toURL()
    } catch (_: URISyntaxException) {
      return null
    } catch (_: IllegalArgumentException) {
      return null
    }
    return resolved.takeIf { it.protocol == "https" }
  }
}
