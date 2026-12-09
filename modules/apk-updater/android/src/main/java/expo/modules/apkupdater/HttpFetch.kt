package expo.modules.apkupdater

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Opens a GET connection and follows redirects by hand, because HttpURLConnection will not cross hosts. */
internal object HttpFetch {
  private const val CONNECT_TIMEOUT_MS = 15_000
  private const val READ_TIMEOUT_MS = 30_000

  /**
   * Returns a connection whose response code is not a redirect. The caller disconnects it. [range] is
   * re-sent on every hop. Throws [IOException] past [HttpRedirects.MAX_REDIRECTS] hops or on a
   * redirect that cannot be followed.
   */
  fun open(url: String, range: String?): HttpURLConnection {
    var current = URL(url)
    var hops = 0
    while (true) {
      val connection = current.openConnection() as HttpURLConnection
      connection.instanceFollowRedirects = false
      connection.connectTimeout = CONNECT_TIMEOUT_MS
      connection.readTimeout = READ_TIMEOUT_MS
      connection.setRequestProperty("Accept-Encoding", "identity")
      range?.let { connection.setRequestProperty("Range", it) }

      val code = connection.responseCode
      if (!HttpRedirects.isRedirect(code)) return connection

      val next = HttpRedirects.next(current, code, connection.getHeaderField("Location"))
      connection.disconnect()
      if (next == null) throw IOException("Redirección no válida ($code)")
      if (++hops > HttpRedirects.MAX_REDIRECTS) throw IOException("Demasiadas redirecciones")
      current = next
    }
  }
}
