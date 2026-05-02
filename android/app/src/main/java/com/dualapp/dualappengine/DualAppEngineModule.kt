package com.hoangnamvu.app.dualappengine

import com.hoangnamvu.app.generated.NativeDualAppEngineSpec
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import java.util.concurrent.Executors

@ReactModule(name = DualAppEngineModule.NAME)
class DualAppEngineModule(reactContext: ReactApplicationContext) :
    NativeDualAppEngineSpec(reactContext) {
  private val executor = Executors.newSingleThreadExecutor()
  private val manager = DualAppEngineManager.get(reactContext.applicationContext)

  override fun getAppLanguage(promise: Promise) = runAsync(promise) { manager.getAppLanguage() }

  override fun setAppLanguage(languageCode: String, promise: Promise) =
      runAsync(promise) { manager.setAppLanguage(languageCode) }

  override fun listCloneableApps(promise: Promise) = runAsync(promise) { manager.listCloneableApps() }

  override fun listImportedApps(promise: Promise) = runAsync(promise) { manager.listImportedApps() }

  override fun importHostApp(packageName: String, promise: Promise) =
      runAsync(promise) { manager.importHostApp(packageName) }

  override fun createClone(packageName: String, displayName: String?, promise: Promise) =
      runAsync(promise) { manager.createClone(packageName, displayName) }

  override fun renameClone(instanceId: String, displayName: String, promise: Promise) =
      runAsync(promise) { manager.renameClone(instanceId, displayName) }

  override fun cleanCloneData(instanceId: String, promise: Promise) =
      runAsync(promise) { manager.cleanCloneData(instanceId) }

  override fun launchClone(instanceId: String, promise: Promise) =
      runAsync(promise) { manager.launchClone(instanceId) }

  override fun listClones(promise: Promise) = runAsync(promise) { manager.listClones() }

  override fun deleteClone(instanceId: String, promise: Promise) {
    executor.execute {
      try {
        manager.deleteClone(instanceId)
        promise.resolve(null)
      } catch (error: Throwable) {
        reject(promise, error)
      }
    }
  }

  override fun syncHostUpdate(packageName: String, promise: Promise) =
      runAsync(promise) { manager.syncHostUpdate(packageName) }

  override fun getDiagnostics(instanceId: String?, promise: Promise) =
      runAsync(promise) { manager.getDiagnostics(instanceId) }

  private fun runAsync(promise: Promise, block: () -> Any?) {
    executor.execute {
      try {
        promise.resolve(convertValue(block()))
      } catch (error: Throwable) {
        reject(promise, error)
      }
    }
  }

  private fun reject(promise: Promise, error: Throwable) {
    DualAppLogStore.add("ERROR", "Native module call failed", error)
    promise.reject("DUAL_APP_ENGINE", error.message, error)
  }

  private fun convertValue(value: Any?): Any? {
    return when (value) {
      null -> null
      is String -> value
      is Boolean -> value
      is Int -> value.toDouble()
      is Long -> value.toDouble()
      is Float -> value.toDouble()
      is Double -> value
      is List<*> -> listToWritableArray(value)
      is Map<*, *> -> mapToWritableMap(value)
      else -> value.toString()
    }
  }

  private fun listToWritableArray(list: List<*>): WritableArray {
    val array = Arguments.createArray()
    list.forEach { value ->
      when (val converted = convertValue(value)) {
        null -> array.pushNull()
        is String -> array.pushString(converted)
        is Boolean -> array.pushBoolean(converted)
        is Double -> array.pushDouble(converted)
        is WritableMap -> array.pushMap(converted)
        is WritableArray -> array.pushArray(converted)
        else -> array.pushString(converted.toString())
      }
    }
    return array
  }

  private fun mapToWritableMap(map: Map<*, *>): WritableMap {
    val writableMap = Arguments.createMap()
    map.forEach { (key, value) ->
      val safeKey = key?.toString() ?: return@forEach
      when (val converted = convertValue(value)) {
        null -> writableMap.putNull(safeKey)
        is String -> writableMap.putString(safeKey, converted)
        is Boolean -> writableMap.putBoolean(safeKey, converted)
        is Double -> writableMap.putDouble(safeKey, converted)
        is WritableMap -> writableMap.putMap(safeKey, converted)
        is WritableArray -> writableMap.putArray(safeKey, converted)
        else -> writableMap.putString(safeKey, converted.toString())
      }
    }
    return writableMap
  }

  companion object {
    const val NAME = "DualAppEngine"
  }
}
