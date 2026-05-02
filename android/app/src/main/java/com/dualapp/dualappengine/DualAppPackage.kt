package com.hoangnamvu.app.dualappengine

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

class DualAppPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? {
    return if (name == DualAppEngineModule.NAME) {
      DualAppEngineModule(reactContext)
    } else {
      null
    }
  }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider =
      ReactModuleInfoProvider {
        mapOf(
            DualAppEngineModule.NAME to
                ReactModuleInfo(
                    DualAppEngineModule.NAME,
                    DualAppEngineModule::class.java.name,
                    false,
                    false,
                    false,
                    false,
                    true,
                ),
        )
      }
}
