package expo.modules.apkupdater

import java.net.URL
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Range-resume, progress throttling, free-space and stale-file rules of the download. */
class DownloadPolicyTest {
  @Test
  fun `no part file starts at zero without a Range header`() {
    assertEquals(ResumePlan.Fetch(0, null, discardPart = false), DownloadResume.plan(0, 1000))
  }

  @Test
  fun `a partial file resumes with a Range header`() {
    assertEquals(ResumePlan.Fetch(400, "bytes=400-", discardPart = false), DownloadResume.plan(400, 1000))
  }

  @Test
  fun `a full part file needs no download`() {
    assertEquals(ResumePlan.AlreadyComplete, DownloadResume.plan(1000, 1000))
  }

  @Test
  fun `an oversized part file is discarded and restarted`() {
    assertEquals(ResumePlan.Fetch(0, null, discardPart = true), DownloadResume.plan(1500, 1000))
  }

  @Test
  fun `206 with the matching Content-Range appends`() {
    assertEquals(ResponseAction.Append, DownloadResume.interpret(206, 400, "bytes 400-999/1000"))
  }

  @Test
  fun `206 with a different start cannot be trusted`() {
    assertEquals(ResponseAction.DiscardAndRetry, DownloadResume.interpret(206, 400, "bytes 0-999/1000"))
    assertEquals(ResponseAction.DiscardAndRetry, DownloadResume.interpret(206, 400, null))
  }

  @Test
  fun `200 on a resume means the server ignored Range so the file is overwritten`() {
    assertEquals(ResponseAction.Overwrite, DownloadResume.interpret(200, 400, null))
  }

  @Test
  fun `200 from zero overwrites`() {
    assertEquals(ResponseAction.Overwrite, DownloadResume.interpret(200, 0, null))
  }

  @Test
  fun `416 discards the part and retries`() {
    assertEquals(ResponseAction.DiscardAndRetry, DownloadResume.interpret(416, 400, null))
  }

  @Test
  fun `other statuses fail`() {
    assertEquals(ResponseAction.Fail, DownloadResume.interpret(500, 0, null))
    assertEquals(ResponseAction.Fail, DownloadResume.interpret(404, 400, null))
    assertEquals(ResponseAction.Fail, DownloadResume.interpret(206, 0, "bytes 0-9/10"))
    assertEquals(ResponseAction.Fail, DownloadResume.interpret(416, 0, null))
  }

  @Test
  fun `progress is throttled to one event per interval plus the last one`() {
    var now = 0L
    val throttle = ProgressThrottle(250) { now }
    assertTrue(throttle.shouldEmit(10, 1000))
    now = 100
    assertFalse(throttle.shouldEmit(20, 1000))
    now = 250
    assertTrue(throttle.shouldEmit(30, 1000))
    now = 260
    assertTrue("the final chunk is always reported", throttle.shouldEmit(1000, 1000))
  }

  @Test
  fun `free space needs three times the APK size`() {
    assertTrue(DownloadPolicy.hasEnoughSpace(usableBytes = 300, apkSize = 100))
    assertFalse(DownloadPolicy.hasEnoughSpace(usableBytes = 299, apkSize = 100))
  }

  @Test
  fun `stale files are every file not belonging to the wanted versionCode`() {
    val names = listOf("290.apk", "290.apk.part", "289.apk", "288.apk.part", "junk.txt")
    assertEquals(listOf("289.apk", "288.apk.part", "junk.txt"), DownloadPolicy.staleFiles(names, 290))
    assertEquals("290.apk.part", DownloadPolicy.partName(290))
    assertEquals("290.apk", DownloadPolicy.apkName(290))
  }

  @Test
  fun `redirects resolve relative locations and require https`() {
    val current = URL("https://github.com/a/b/releases/latest/download/update.json")
    assertEquals(URL("https://github.com/x"), HttpRedirects.next(current, 302, "/x"))
    assertEquals(URL("https://objects.githubusercontent.com/f"), HttpRedirects.next(current, 307, "https://objects.githubusercontent.com/f"))
    assertNull("downgrade to http is refused", HttpRedirects.next(current, 302, "http://github.com/x"))
    assertNull("not a redirect", HttpRedirects.next(current, 200, "/x"))
    assertNull("missing Location", HttpRedirects.next(current, 302, null))
    assertNull("garbage Location", HttpRedirects.next(current, 302, "ht!tp://%%%"))
    assertTrue(HttpRedirects.isRedirect(301) && HttpRedirects.isRedirect(303) && HttpRedirects.isRedirect(308))
    assertEquals(5, HttpRedirects.MAX_REDIRECTS)
  }
}
