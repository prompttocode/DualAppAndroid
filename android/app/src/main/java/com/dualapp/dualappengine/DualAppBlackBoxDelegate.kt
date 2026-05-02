package com.hoangnamvu.app.dualappengine

import android.app.Application
import android.content.Context
import top.niunaijun.blackbox.BlackBoxCore
import top.niunaijun.blackbox.app.configuration.AppLifecycleCallback
import top.niunaijun.blackbox.app.configuration.ClientConfiguration

class DualAppBlackBoxDelegate {
  fun attachBaseContext(application: Application, base: Context?) {
    if (base == null) {
      return
    }

    try {
      BlackBoxCore.get().closeCodeInit()
    } catch (error: Throwable) {
      DualAppLogStore.add("WARN", "closeCodeInit failed", error)
    }

    try {
      BlackBoxCore.get().onBeforeMainApplicationAttach(application, base)
    } catch (error: Throwable) {
      DualAppLogStore.add("WARN", "onBeforeMainApplicationAttach failed", error)
    }

    try {
      BlackBoxCore.get().doAttachBaseContext(
          base,
          object : ClientConfiguration() {
            override fun getHostPackageName(): String = base.packageName

            override fun isHideRoot(): Boolean = true

            override fun isEnableDaemonService(): Boolean = false

            override fun isEnableLauncherActivity(): Boolean = true

            override fun isUseVpnNetwork(): Boolean = false

            override fun isDisableFlagSecure(): Boolean = false
          },
      )

      BlackBoxCore.get().addAppLifecycleCallback(
          object : AppLifecycleCallback() {
            override fun beforeCreateApplication(
                packageName: String?,
                processName: String?,
                context: Context?,
                userId: Int,
            ) {
              DualAppLogStore.add(
                  "INFO",
                  "Preparing virtual app ${packageName ?: "unknown"} for user $userId in process ${processName ?: "unknown"}",
              )
            }

            override fun afterApplicationOnCreate(
                packageName: String?,
                processName: String?,
                application: Application?,
                userId: Int,
            ) {
              DualAppLogStore.add(
                  "INFO",
                  "Virtual app ${packageName ?: "unknown"} is live for user $userId",
              )
            }
          },
      )
    } catch (error: Throwable) {
      DualAppLogStore.add("ERROR", "BlackBox attachBaseContext failed", error)
    }

    try {
      BlackBoxCore.get().onAfterMainApplicationAttach(application, base)
    } catch (error: Throwable) {
      DualAppLogStore.add("WARN", "onAfterMainApplicationAttach failed", error)
    }
  }

  fun onCreate(application: Application) {
    try {
      BlackBoxCore.get().doCreate()
      BlackBoxCore.get().addServiceAvailableCallback {
        DualAppLogStore.add("INFO", "BlackBox services became available")
      }
      DualAppLogStore.add("INFO", "BlackBox initialized for ${application.packageName}")
    } catch (error: Throwable) {
      DualAppLogStore.add("ERROR", "BlackBox create failed", error)
    }
  }
}
