package expo.modules.apkupdater

import android.content.pm.PackageInstaller
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** PackageInstaller status codes to the contract's reason codes. */
class InstallStatusMapperTest {
  private fun reason(status: Int) = InstallStatusMapper.map(status, "m")?.reason

  @Test
  fun `pending user action is its own status without a reason`() {
    val event = InstallStatusMapper.map(PackageInstaller.STATUS_PENDING_USER_ACTION, null)!!
    assertEquals("pending_user_action", event.status)
    assertNull(event.reason)
  }

  @Test
  fun `success emits nothing because the process is killed`() {
    assertNull(InstallStatusMapper.map(PackageInstaller.STATUS_SUCCESS, null))
  }

  @Test
  fun `failures map to reasons`() {
    assertEquals("blocked", reason(PackageInstaller.STATUS_FAILURE_BLOCKED))
    assertEquals("conflict", reason(PackageInstaller.STATUS_FAILURE_CONFLICT))
    assertEquals("storage", reason(PackageInstaller.STATUS_FAILURE_STORAGE))
    assertEquals("incompatible", reason(PackageInstaller.STATUS_FAILURE_INCOMPATIBLE))
    assertEquals("aborted", reason(PackageInstaller.STATUS_FAILURE_ABORTED))
    assertEquals("invalid", reason(PackageInstaller.STATUS_FAILURE_INVALID))
    assertEquals("unknown", reason(PackageInstaller.STATUS_FAILURE))
    assertEquals("unknown", reason(999))
  }

  @Test
  fun `the map form carries status reason and message and drops nulls`() {
    val blocked = InstallStatusMapper.map(PackageInstaller.STATUS_FAILURE_BLOCKED, "auto blocker")!!.toMap()
    assertEquals(mapOf("status" to "failure", "reason" to "blocked", "message" to "auto blocker"), blocked)
    val pending = InstallStatusMapper.map(PackageInstaller.STATUS_PENDING_USER_ACTION, null)!!.toMap()
    assertEquals(mapOf("status" to "pending_user_action"), pending)
  }
}
