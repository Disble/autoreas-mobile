package expo.modules.apkupdater

import java.io.ByteArrayInputStream
import java.io.InputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BoundedReadTest {
  /** Fails like Android below API 33, where `InputStream.readNBytes(int)` does not exist. */
  private class NoReadNBytesStream(bytes: ByteArray) : ByteArrayInputStream(bytes) {
    override fun readNBytes(len: Int): ByteArray = throw NoSuchMethodError("readNBytes is API 33+")
  }

  @Test
  fun `reads a body without InputStream readNBytes`() {
    val text = BoundedRead.utf8OrNull(NoReadNBytesStream("{\"a\":1}".toByteArray()), 64)

    assertEquals("{\"a\":1}", text)
  }

  @Test
  fun `reads a body exactly at the limit`() {
    val body = "x".repeat(64)

    assertEquals(body, BoundedRead.utf8OrNull(ByteArrayInputStream(body.toByteArray()), 64))
  }

  @Test
  fun `returns null for a body over the limit`() {
    val stream: InputStream = ByteArrayInputStream(ByteArray(100 * 1024) { 'x'.code.toByte() })

    assertNull(BoundedRead.utf8OrNull(stream, 64 * 1024))
  }
}
