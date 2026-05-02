package com.hoangnamvu.app.dualappengine

import android.app.Activity
import android.os.Bundle
import android.widget.Toast

class CloneRouteActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    val instanceId =
        intent?.getStringExtra("instanceId")
            ?: intent?.data?.getQueryParameter("instanceId")

    if (instanceId.isNullOrBlank()) {
      DualAppLogStore.add("WARN", "CloneRouteActivity opened without an instanceId")
      finish()
      return
    }

    val launched =
        runCatching { DualAppEngineManager.get(applicationContext).launchCloneFromRoute(instanceId) }
            .getOrElse {
              DualAppLogStore.add("ERROR", "Clone routing failed", it)
              false
            }

    if (!launched) {
      Toast.makeText(this, "Unable to launch this clone right now.", Toast.LENGTH_SHORT).show()
    }

    finish()
  }
}
