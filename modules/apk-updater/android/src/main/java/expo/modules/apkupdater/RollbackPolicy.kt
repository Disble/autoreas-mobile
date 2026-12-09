package expo.modules.apkupdater

/** Decision of the never-backwards rule. */
sealed interface RollbackDecision {
  /** The manifest is older than one already seen. */
  data object Rollback : RollbackDecision

  /** The manifest is acceptable; [highestSeen] is the value to store. */
  data class Accept(val highestSeen: Long) : RollbackDecision
}

/** S4.4: the app rejects any manifest whose versionCode is lower than the highest it has seen. */
object RollbackPolicy {
  /** Compares the stored highest versionCode with the manifest's. */
  fun evaluate(seen: Long, manifestVersionCode: Long): RollbackDecision =
    if (manifestVersionCode < seen) RollbackDecision.Rollback else RollbackDecision.Accept(maxOf(seen, manifestVersionCode))
}
