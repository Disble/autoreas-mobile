package expo.modules.apkupdater

import org.junit.Assert.assertEquals
import org.junit.Test

/** Never backwards (S4.4): a lower versionCode is a rollback; equal or higher raises the stored value. */
class RollbackPolicyTest {
  @Test
  fun `a lower versionCode is a rollback`() {
    assertEquals(RollbackDecision.Rollback, RollbackPolicy.evaluate(seen = 300, manifestVersionCode = 299))
  }

  @Test
  fun `an equal versionCode is accepted and keeps the value`() {
    assertEquals(RollbackDecision.Accept(300), RollbackPolicy.evaluate(300, 300))
  }

  @Test
  fun `a higher versionCode is accepted and raises the value`() {
    assertEquals(RollbackDecision.Accept(310), RollbackPolicy.evaluate(300, 310))
  }

  @Test
  fun `nothing seen yet accepts anything`() {
    assertEquals(RollbackDecision.Accept(1), RollbackPolicy.evaluate(0, 1))
  }
}
