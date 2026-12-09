package expo.modules.apkupdater

import java.io.ByteArrayOutputStream
import java.io.InputStream

/**
 * Reads a small HTTP body with a size cap. Uses only `read(ByteArray)`: `InputStream.readNBytes`
 * exists from API 33 and throws `NoSuchMethodError` on older Android.
 */
object BoundedRead {
  /** The whole [stream] as UTF-8, or null when it holds more than [maxBytes]. Does not close it. */
  fun utf8OrNull(stream: InputStream, maxBytes: Int): String? {
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(8 * 1024)
    while (true) {
      val read = stream.read(buffer)
      if (read < 0) return out.toString(Charsets.UTF_8.name())
      if (out.size() + read > maxBytes) return null
      out.write(buffer, 0, read)
    }
  }
}
