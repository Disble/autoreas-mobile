package expo.modules.apkupdater

import android.Manifest
import android.app.Application
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import androidx.test.core.app.ApplicationProvider
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/** Robolectric tests: preferences round-trip, the notification guard and both receivers. */
@RunWith(RobolectricTestRunner::class)
class ApkUpdaterAndroidTest {
  private val application: Application = ApplicationProvider.getApplicationContext()
  private val context: Context = application
  private val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  @Before
  fun setUp() {
    context.getSharedPreferences(UpdaterPrefs.FILE_NAME, Context.MODE_PRIVATE).edit().clear().commit()
    InstallStatusBus.listener = null
  }

  @After
  fun tearDown() {
    InstallStatusBus.listener = null
  }

  @Test
  fun `prefs default to empty and round trip`() {
    val prefs = UpdaterPrefs(context)
    assertNull(prefs.lastCheckAt)
    assertEquals(0L, prefs.highestVersionCodeSeen)
    assertNull(prefs.pendingInstallVersionCode)

    prefs.lastCheckAt = 1234L
    prefs.highestVersionCodeSeen = 290L
    prefs.pendingInstallVersionCode = 291L
    val reread = UpdaterPrefs(context)
    assertEquals(1234L, reread.lastCheckAt)
    assertEquals(290L, reread.highestVersionCodeSeen)
    assertEquals(291L, reread.pendingInstallVersionCode)

    reread.pendingInstallVersionCode = null
    assertNull(UpdaterPrefs(context).pendingInstallVersionCode)
  }

  @Test
  fun `the guard notifies only on a matching pending versionCode`() {
    assertFalse(UpdateNotificationGuard.shouldNotify(null, 291))
    assertFalse(UpdateNotificationGuard.shouldNotify(290, 291))
    assertTrue(UpdateNotificationGuard.shouldNotify(291, 291))
  }

  @Test
  fun `a matching update posts the notification and clears the pending value`() {
    shadowOf(application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
    UpdaterPrefs(context).pendingInstallVersionCode = 291L

    assertTrue(handlePackageReplaced(context, 291L, "2.9.1", null))

    val notification = shadowOf(manager).allNotifications.single()
    assertEquals("Autoreas actualizada", notification.extras.getString("android.title"))
    assertEquals("Actualizada a la versión 2.9.1", notification.extras.getString("android.text"))
    assertEquals(UPDATE_CHANNEL_ID, notification.channelId)
    assertNotNull(manager.getNotificationChannel(UPDATE_CHANNEL_ID))
    assertNull(UpdaterPrefs(context).pendingInstallVersionCode)
  }

  @Test
  fun `a mismatching versionCode stays silent and keeps the pending value`() {
    shadowOf(application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
    UpdaterPrefs(context).pendingInstallVersionCode = 291L

    assertFalse(handlePackageReplaced(context, 300L, "3.0.0", null))

    assertTrue(shadowOf(manager).allNotifications.isEmpty())
    assertEquals(291L, UpdaterPrefs(context).pendingInstallVersionCode)
  }

  @Test
  fun `without the notification permission the value is cleared and nothing is posted`() {
    shadowOf(application).denyPermissions(Manifest.permission.POST_NOTIFICATIONS)
    UpdaterPrefs(context).pendingInstallVersionCode = 291L

    assertFalse(handlePackageReplaced(context, 291L, "2.9.1", null))

    assertTrue(shadowOf(manager).allNotifications.isEmpty())
    assertNull(UpdaterPrefs(context).pendingInstallVersionCode)
  }

  @Test
  fun `the updated receiver ignores other actions`() {
    ApkUpdatedReceiver().onReceive(context, Intent(Intent.ACTION_BOOT_COMPLETED))
    assertTrue(shadowOf(manager).allNotifications.isEmpty())
  }

  @Test
  fun `the updated receiver handles my package replaced`() {
    UpdaterPrefs(context).pendingInstallVersionCode = 123456L
    ApkUpdatedReceiver().onReceive(context, Intent(Intent.ACTION_MY_PACKAGE_REPLACED))
    // The Robolectric package has its own versionCode, so the guard decides; either way no crash.
    assertTrue(shadowOf(manager).allNotifications.size <= 1)
  }

  @Test
  fun `pending user action launches the confirmation and forwards the event`() {
    val received = mutableListOf<InstallEvent>()
    InstallStatusBus.listener = { received += it }
    val confirm = Intent("test.CONFIRM")
    val intent = Intent().putExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_PENDING_USER_ACTION)
      .putExtra(Intent.EXTRA_INTENT, confirm)

    ApkInstallStatusReceiver().onReceive(context, intent)

    val started = shadowOf(application).nextStartedActivity
    assertEquals("test.CONFIRM", started.action)
    assertTrue(started.flags and Intent.FLAG_ACTIVITY_NEW_TASK != 0)
    assertEquals("pending_user_action", received.single().status)
  }

  @Test
  fun `pending user action still launches the confirmation when the module is gone`() {
    val intent = Intent().putExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_PENDING_USER_ACTION)
      .putExtra(Intent.EXTRA_INTENT, Intent("test.CONFIRM"))
    ApkInstallStatusReceiver().onReceive(context, intent)
    assertNotNull(shadowOf(application).nextStartedActivity)
  }

  @Test
  fun `a failure is forwarded and clears the pending install`() {
    UpdaterPrefs(context).pendingInstallVersionCode = 291L
    val received = mutableListOf<InstallEvent>()
    InstallStatusBus.listener = { received += it }
    val intent = Intent().putExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE_BLOCKED)
      .putExtra(PackageInstaller.EXTRA_STATUS_MESSAGE, "blocked by Auto Blocker")

    ApkInstallStatusReceiver().onReceive(context, intent)

    assertEquals("blocked", received.single().reason)
    assertEquals("blocked by Auto Blocker", received.single().message)
    assertNull(UpdaterPrefs(context).pendingInstallVersionCode)
    assertNull(shadowOf(application).nextStartedActivity)
  }

  @Test
  fun `a success status emits nothing`() {
    val received = mutableListOf<InstallEvent>()
    InstallStatusBus.listener = { received += it }
    ApkInstallStatusReceiver().onReceive(context, Intent().putExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_SUCCESS))
    assertTrue(received.isEmpty())
  }
}
