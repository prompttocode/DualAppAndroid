package com.hoangnamvu.app

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.hoangnamvu.app.dualappengine.DualAppBlackBoxDelegate
import com.hoangnamvu.app.dualappengine.DualAppPackage

class MainApplication : Application(), ReactApplication {

  private val dualAppBlackBoxDelegate = DualAppBlackBoxDelegate()

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(DualAppPackage())
        },
    )
  }

  override fun attachBaseContext(base: android.content.Context?) {
    super.attachBaseContext(base)
    dualAppBlackBoxDelegate.attachBaseContext(this, base)
  }

  override fun onCreate() {
    super.onCreate()
    dualAppBlackBoxDelegate.onCreate(this)
    loadReactNative(this)
  }
}
