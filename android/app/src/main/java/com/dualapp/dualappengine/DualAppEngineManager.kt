package com.hoangnamvu.app.dualappengine

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.StatFs
import androidx.core.content.ContextCompat
import java.io.File
import java.util.UUID
import top.niunaijun.blackbox.BlackBoxCore
import top.niunaijun.blackbox.core.env.BEnvironment
import top.niunaijun.blackbox.entity.pm.InstallResult

class DualAppEngineManager private constructor(private val appContext: Context) {
  private val stateStore = DualAppStateStore(appContext)
  private val packageManager = appContext.packageManager
  private val settingsPrefs =
      appContext.getSharedPreferences(APP_SETTINGS_PREFS, Context.MODE_PRIVATE)

  fun getAppLanguage(): String {
    return normalizeAppLanguageCode(
        settingsPrefs.getString(KEY_APP_LANGUAGE, DEFAULT_APP_LANGUAGE),
    )
  }

  fun setAppLanguage(languageCode: String): String {
    val normalizedLanguageCode = normalizeAppLanguageCode(languageCode)
    settingsPrefs.edit().putString(KEY_APP_LANGUAGE, normalizedLanguageCode).apply()
    return normalizedLanguageCode
  }

  fun listCloneableApps(): List<Map<String, Any?>> {
    val clonesByPackage =
        stateStore.listClones().groupingBy { it.packageName }.eachCount()

    return getInstalledPackagesCompat(packageManager)
        .asSequence()
        .filter { it.packageName != appContext.packageName }
        .filter { packageManager.getLaunchIntentForPackage(it.packageName) != null }
        .map { packageInfo ->
          val applicationInfo =
              packageInfo.applicationInfo
                  ?: throw IllegalStateException(
                      "ApplicationInfo missing for installed package ${packageInfo.packageName}",
                  )
          val profile = DualAppCompatibilityRegistry.resolve(packageInfo.packageName)
          mapOf(
              "package" to packageInfo.packageName,
              "label" to applicationInfo.loadLabel(packageManager).toString(),
              "version" to (packageInfo.versionName ?: "0"),
              "icon" to iconToDataUri(appContext, applicationInfo.loadIcon(packageManager)),
              "sourceType" to "host",
              "splitApk" to !(applicationInfo.splitSourceDirs.isNullOrEmpty()),
              "abi" to buildAbiSummary(applicationInfo, packageInfo),
              "managedCloneCount" to (clonesByPackage[packageInfo.packageName] ?: 0),
              "compatibilityProfile" to profile.toMap(),
          )
        }
        .sortedBy { (it["label"] as? String).orEmpty().lowercase() }
        .toList()
  }

  fun listImportedApps(): List<Map<String, Any?>> {
    val clonesByPackage =
        stateStore.listClones().groupingBy { it.packageName }.eachCount()

    return stateStore.listImportedApps().map { imported ->
      val profile = DualAppCompatibilityRegistry.resolve(imported.packageName)
      mapOf(
          "packageName" to imported.packageName,
          "displayName" to imported.displayName,
          "icon" to imported.icon,
          "versionName" to imported.versionName,
          "sourceType" to imported.sourceType,
          "sourceRef" to imported.sourceRef,
          "splitApk" to imported.splitApk,
          "abi" to imported.abi,
          "importedAt" to imported.importedAt.toDouble(),
          "lastSyncedAt" to imported.lastSyncedAt.toDouble(),
          "cloneCount" to (clonesByPackage[imported.packageName] ?: 0),
          "compatibilityProfile" to profile.toMap(),
      )
    }
  }

  fun importHostApp(packageName: String): Map<String, Any?> {
    val packageInfo =
        getPackageInfoCompat(packageManager, packageName)
            ?: throw IllegalArgumentException("Package is not installed on host: $packageName")
    val applicationInfo =
        packageInfo.applicationInfo
            ?: throw IllegalStateException("ApplicationInfo missing for installed package $packageName")

    val record =
        ImportedAppRecord(
            packageName = packageInfo.packageName,
            displayName = applicationInfo.loadLabel(packageManager).toString(),
            icon = iconToDataUri(appContext, applicationInfo.loadIcon(packageManager)),
            versionName = packageInfo.versionName ?: "0",
            sourceType = "host",
            sourceRef = packageInfo.packageName,
            splitApk = !(applicationInfo.splitSourceDirs.isNullOrEmpty()),
            abi = buildAbiSummary(applicationInfo, packageInfo),
            importedAt = System.currentTimeMillis(),
            lastSyncedAt = System.currentTimeMillis(),
        )

    stateStore.saveImportedApp(record)
    stateStore.updateLastError(null)
    DualAppLogStore.add("INFO", "Imported host package ${record.packageName}")
    return importedToMap(record)
  }

  fun createClone(packageName: String, preferredDisplayName: String?): Map<String, Any?> {
    val imported =
        stateStore.getImportedApp(packageName)
            ?: runCatching { importHostApp(packageName) }.getOrNull()?.let {
              stateStore.getImportedApp(packageName)
            }
            ?: throw IllegalArgumentException("Package has not been imported: $packageName")

    val existingUsers =
        BlackBoxCore.get().getUsers().map { it.id }.toSet() +
            stateStore.listClones().map { it.virtualUserId }.toSet()

    val virtualUserId = stateStore.allocateVirtualUserId(existingUsers)
    val installResult = installImportedPackage(imported, virtualUserId)

    if (!installResult.success) {
      stateStore.updateLastError(installResult.msg)
      DualAppLogStore.add(
          "ERROR",
          "Failed to create clone for $packageName on user $virtualUserId: ${installResult.msg}",
      )
      throw IllegalStateException(installResult.msg ?: "BlackBox install failed")
    }

    val cloneOrdinal =
        stateStore.listClones().count { it.packageName == packageName } + 1
    val profile = DualAppCompatibilityRegistry.resolve(packageName)
    val resolvedDisplayName =
        preferredDisplayName.toNormalizedDisplayName() ?: "${imported.displayName} $cloneOrdinal"
    val clone =
        CloneRecord(
            instanceId = UUID.randomUUID().toString(),
            packageName = imported.packageName,
            virtualUserId = virtualUserId,
            displayName = resolvedDisplayName,
            icon = imported.icon,
            state = "ready",
            createdAt = System.currentTimeMillis(),
            lastLaunchAt = null,
            runtimePreparedAt = null,
            compatFlags = profile.hookFlags,
            sourceType = imported.sourceType,
        )

    stateStore.upsertClone(clone)
    stateStore.updateLastError(null)
    DualAppLogStore.add(
        "INFO",
        "Created clone ${clone.instanceId} for ${clone.packageName} on virtual user $virtualUserId",
    )
    return cloneToMap(clone)
  }

  fun renameClone(instanceId: String, preferredDisplayName: String): Map<String, Any?> {
    val clone = stateStore.findClone(instanceId) ?: throw IllegalArgumentException("Clone not found: $instanceId")
    val resolvedDisplayName = preferredDisplayName.toNormalizedDisplayName() ?: clone.displayName
    val updated = clone.copy(displayName = resolvedDisplayName)
    stateStore.upsertClone(updated)
    stateStore.updateLastError(null)
    DualAppLogStore.add(
        "INFO",
        "Renamed clone ${clone.instanceId} from ${clone.displayName} to ${updated.displayName}",
    )
    return cloneToMap(updated)
  }

  fun cleanCloneData(instanceId: String): Map<String, Any?> {
    val clone = stateStore.findClone(instanceId) ?: throw IllegalArgumentException("Clone not found: $instanceId")
    val imported =
        stateStore.getImportedApp(clone.packageName)
            ?: throw IllegalStateException("Imported source missing for ${clone.packageName}")

    if (BlackBoxCore.get().isInstalled(clone.packageName, clone.virtualUserId)) {
      BlackBoxCore.get().stopPackage(clone.packageName, clone.virtualUserId)
      BlackBoxCore.get().clearPackage(clone.packageName, clone.virtualUserId)
    } else {
      val reinstall = installImportedPackage(imported, clone.virtualUserId)
      if (!reinstall.success) {
        stateStore.updateLastError(reinstall.msg)
        throw IllegalStateException(reinstall.msg ?: "Failed to reinstall clone before cleaning")
      }
    }

    val updated =
        clone.copy(
            state = "ready",
            lastLaunchAt = null,
            runtimePreparedAt = null,
        )
    stateStore.upsertClone(updated)
    stateStore.updateLastError(null)
    DualAppLogStore.add(
        "INFO",
        "Cleared data for clone ${clone.instanceId} on virtual user ${clone.virtualUserId}",
    )
    return cloneToMap(updated)
  }

  fun launchClone(instanceId: String): Map<String, Any?> {
    val clone = stateStore.findClone(instanceId) ?: throw IllegalArgumentException("Clone not found: $instanceId")
    val imported =
        stateStore.getImportedApp(clone.packageName)
            ?: throw IllegalStateException("Imported source missing for ${clone.packageName}")

    if (!BlackBoxCore.get().isInstalled(clone.packageName, clone.virtualUserId)) {
      val reinstall = installImportedPackage(imported, clone.virtualUserId)
      if (!reinstall.success) {
        stateStore.updateLastError(reinstall.msg)
        throw IllegalStateException(reinstall.msg ?: "Failed to reinstall clone before launch")
      }
    }

    val success = BlackBoxCore.get().launchApk(clone.packageName, clone.virtualUserId)
    val updated =
        clone.copy(
            state = if (success) "running" else "error",
            lastLaunchAt = System.currentTimeMillis(),
        )
    stateStore.upsertClone(updated)
    if (!success) {
      stateStore.updateLastError("launchApk returned false for ${clone.packageName}")
    } else {
      stateStore.updateLastError(null)
    }
    DualAppLogStore.add(
        if (success) "INFO" else "WARN",
        "Launch request for ${clone.packageName} (${clone.instanceId}) returned $success",
    )

    return mapOf(
        "success" to success,
        "message" to if (success) "Launch dispatched to BlackBox" else "BlackBox could not launch the clone",
        "instanceId" to clone.instanceId,
        "packageName" to clone.packageName,
        "virtualUserId" to clone.virtualUserId,
        "routedVia" to "blackbox-launcher",
    )
  }

  fun deleteClone(instanceId: String) {
    val clone = stateStore.findClone(instanceId) ?: throw IllegalArgumentException("Clone not found: $instanceId")
    runCatching {
          BlackBoxCore.get().uninstallPackageAsUser(clone.packageName, clone.virtualUserId)
        }
        .onFailure { DualAppLogStore.add("WARN", "Engine uninstall failed for $instanceId", it) }
    stateStore.removeClone(instanceId)
    DualAppLogStore.add(
        "INFO",
        "Deleted clone ${clone.instanceId} for ${clone.packageName} on user ${clone.virtualUserId}",
    )
  }

  fun listClones(): List<Map<String, Any?>> = stateStore.listClones().map(::cloneToMap)

  fun syncHostUpdate(packageName: String): Map<String, Any?> {
    val imported =
        stateStore.getImportedApp(packageName)
            ?: throw IllegalArgumentException("Imported package not found: $packageName")
    val clones = stateStore.listClones().filter { it.packageName == packageName }
    var succeeded = 0
    var failed = 0

    clones.forEach { clone ->
      val result = installImportedPackage(imported, clone.virtualUserId)
      if (result.success) {
        succeeded += 1
      } else {
        failed += 1
        DualAppLogStore.add(
            "WARN",
            "Sync failed for ${clone.instanceId}: ${result.msg ?: "unknown"}",
        )
      }
    }

    val refreshed =
        imported.copy(
            lastSyncedAt = System.currentTimeMillis(),
        )
    stateStore.saveImportedApp(refreshed)
    stateStore.updateLastError(if (failed > 0) "$failed clone(s) failed to sync" else null)

    return mapOf(
        "packageName" to packageName,
        "updatedClones" to succeeded,
        "failedClones" to failed,
        "succeeded" to (failed == 0),
        "message" to "Synced $succeeded clone(s), $failed failure(s)",
        "sourceType" to imported.sourceType,
    )
  }

  fun getDiagnostics(instanceId: String?): Map<String, Any?> {
    val clone = instanceId?.let { stateStore.findClone(it) }
    val imported = clone?.packageName?.let { stateStore.getImportedApp(it) }
    val virtualRoot = BEnvironment.getVirtualRoot()
    val stat = StatFs(virtualRoot.absolutePath)
    val lastError = stateStore.getLastError()
    val requestedPermissions =
        listOf(
            mapOf(
                "name" to Manifest.permission.QUERY_ALL_PACKAGES,
                "granted" to declaresPermission(appContext, Manifest.permission.QUERY_ALL_PACKAGES),
                "kind" to "manifest",
            ),
            mapOf(
                "name" to Manifest.permission.POST_NOTIFICATIONS,
                "granted" to
                    (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                        ContextCompat.checkSelfPermission(appContext, Manifest.permission.POST_NOTIFICATIONS) ==
                            PackageManager.PERMISSION_GRANTED),
                "kind" to "runtime",
            ),
        )

    val profile =
        clone?.let { DualAppCompatibilityRegistry.resolve(it.packageName).toMap() }
            ?: imported?.let { DualAppCompatibilityRegistry.resolve(it.packageName).toMap() }

    val warnings = mutableListOf<String>()
    if (imported?.splitApk == true) {
      warnings.add("This source uses split packages. Complex bundles may still fail.")
    }
    if ((profile?.get("requiresGms") as? Boolean) == true && !BlackBoxCore.get().isSupportGms()) {
      warnings.add("This package expects Google services, but bundled GMS is not enabled in v1.")
    }
    lastError?.let { warnings.add("Last engine error: $it") }

    return mapOf(
        "hooks" to
            mapOf(
                "engineReady" to true,
                "is64Bit" to BlackBoxCore.is64Bit(),
                "supportsGms" to BlackBoxCore.get().isSupportGms(),
                "registeredUsers" to BlackBoxCore.get().getUsers().map { it.id.toDouble() },
                "recentLogCount" to DualAppLogStore.snapshot().size,
            ),
        "storage" to
            mapOf(
                "virtualRoot" to virtualRoot.absolutePath,
                "externalRoot" to (BEnvironment.getExternalVirtualRoot()?.absolutePath ?: ""),
                "totalBytes" to stat.totalBytes.toDouble(),
                "freeBytes" to stat.availableBytes.toDouble(),
                "importedApps" to stateStore.listImportedApps().size,
                "cloneCount" to stateStore.listClones().size,
            ),
        "permissions" to requestedPermissions,
        "lastError" to lastError,
        "deviceInfo" to
            mapOf(
                "brand" to Build.BRAND,
                "manufacturer" to Build.MANUFACTURER,
                "model" to Build.MODEL,
                "sdkInt" to Build.VERSION.SDK_INT,
                "supportedAbis" to Build.SUPPORTED_ABIS.toList(),
                "hostPackage" to appContext.packageName,
            ),
        "selectedClone" to clone?.let(::cloneToMap),
        "selectedImport" to imported?.let(::importedToMap),
        "compatibilityProfile" to profile,
        "warnings" to warnings,
        "recentLogs" to DualAppLogStore.snapshot(),
    )
  }

  fun launchCloneFromRoute(instanceId: String): Boolean {
    return runCatching { launchClone(instanceId) }.isSuccess
  }

  private fun installImportedPackage(imported: ImportedAppRecord, virtualUserId: Int): InstallResult {
    return when (imported.sourceType) {
      "host" -> BlackBoxCore.get().installPackageAsUser(imported.packageName, virtualUserId)
      else -> InstallResult().installError("Unsupported source type: ${imported.sourceType}")
    }
  }

  private fun importedToMap(imported: ImportedAppRecord): Map<String, Any?> {
    val cloneCount = stateStore.listClones().count { it.packageName == imported.packageName }
    return mapOf(
        "packageName" to imported.packageName,
        "displayName" to imported.displayName,
        "icon" to imported.icon,
        "versionName" to imported.versionName,
        "sourceType" to imported.sourceType,
        "sourceRef" to imported.sourceRef,
        "splitApk" to imported.splitApk,
        "abi" to imported.abi,
        "importedAt" to imported.importedAt.toDouble(),
        "lastSyncedAt" to imported.lastSyncedAt.toDouble(),
        "cloneCount" to cloneCount,
        "compatibilityProfile" to DualAppCompatibilityRegistry.resolve(imported.packageName).toMap(),
    )
  }

  private fun cloneToMap(clone: CloneRecord): Map<String, Any?> {
    val storageBytes = computeCloneStorageBytes(clone)
    val profile = DualAppCompatibilityRegistry.resolve(clone.packageName)
    val readiness = deriveCloneReadiness(clone, storageBytes, profile)
    return mapOf(
        "instanceId" to clone.instanceId,
        "packageName" to clone.packageName,
        "virtualUserId" to clone.virtualUserId,
        "displayName" to clone.displayName,
        "icon" to clone.icon,
        "state" to clone.state,
        "readinessState" to readiness.state,
        "readinessLabel" to readiness.label,
        "readinessHint" to readiness.hint,
        "storageBytes" to storageBytes.toDouble(),
        "createdAt" to clone.createdAt.toDouble(),
        "lastLaunchAt" to clone.lastLaunchAt?.toDouble(),
        "compatFlags" to clone.compatFlags,
        "sourceType" to clone.sourceType,
        "compatibilityProfile" to profile.toMap(),
    )
  }

  private fun deriveCloneReadiness(
      clone: CloneRecord,
      storageBytes: Long,
      profile: CompatibilityProfileModel,
  ): CloneReadinessModel {
    val hasUserLaunch = clone.lastLaunchAt != null
    val gmsUnsupported = profile.requiresGms && !BlackBoxCore.get().isSupportGms()
    val readyThresholdBytes = readinessThresholdBytes(profile)

    return when {
      clone.state == "error" && gmsUnsupported ->
          CloneReadinessModel(
              state = "limited_compatibility",
              label = "Có thể không tương thích",
              hint = "App này cần dịch vụ Google hoặc môi trường đặc biệt nên có thể vẫn lỗi dù đã tạo data.",
          )
      clone.state == "error" ->
          CloneReadinessModel(
              state = "attention",
              label = "Cần kiểm tra",
              hint = "Lần mở gần nhất chưa ổn định. Hãy mở lại hoặc dọn sạch dữ liệu clone nếu cần.",
          )
      profile.knownBroken && hasUserLaunch ->
          CloneReadinessModel(
              state = "limited_compatibility",
              label = "Có thể không tương thích",
              hint = "Nhóm app này thường không chạy ổn trong container hiện tại.",
          )
      !hasUserLaunch ->
          CloneReadinessModel(
              state = "not_initialized",
              label = "Chưa khởi tạo xong",
              hint = "Hãy mở app lần đầu để app tự tạo dữ liệu và môi trường làm việc riêng.",
          )
      gmsUnsupported && storageBytes < readyThresholdBytes ->
          CloneReadinessModel(
              state = "limited_compatibility",
              label = "Có thể không tương thích",
              hint = "App này vẫn chưa tạo đủ môi trường chạy và còn thiếu dịch vụ Google cần thiết.",
          )
      storageBytes < readyThresholdBytes ->
          CloneReadinessModel(
              state = "initializing",
              label = "Đang khởi tạo",
              hint = "App đã được mở nhưng còn đang tạo database, cache và cấu hình nội bộ. Hãy để app chạy thêm một lúc.",
          )
      else ->
          CloneReadinessModel(
              state = "ready",
              label = "Đã sẵn sàng",
              hint = "Clone đã có dữ liệu khởi tạo cơ bản và thường sẽ dùng ổn định hơn.",
          )
    }
  }

  private fun readinessThresholdBytes(profile: CompatibilityProfileModel): Long {
    return when {
      profile.knownBroken -> 16L * 1024L
      profile.requiresGms && profile.needsNativeHook -> 192L * 1024L
      profile.needsNativeHook -> 128L * 1024L
      profile.requiresGms -> 96L * 1024L
      else -> 32L * 1024L
    }
  }

  private fun computeCloneStorageBytes(clone: CloneRecord): Long {
    val hostDataDir = File(appContext.applicationInfo.dataDir)
    val candidates =
        linkedSetOf(
            BEnvironment.getDataDir(clone.packageName, clone.virtualUserId),
            BEnvironment.getDeDataDir(clone.packageName, clone.virtualUserId),
        )

    runCatching { BEnvironment.getExternalObbDir(clone.packageName, clone.virtualUserId) }
        .getOrNull()
        ?.let(candidates::add)

    runCatching { BEnvironment.getExternalDataDir(clone.packageName, clone.virtualUserId) }
        .getOrNull()
        ?.let(candidates::add)

    runCatching {
          hostDataDir.listFiles()?.forEach { entry ->
            val name = entry.name
            if (name == "webview_${clone.virtualUserId}" ||
                name.startsWith("webview_${clone.virtualUserId}_") ||
                name.startsWith("webview_db_${clone.virtualUserId}_")) {
              candidates.add(entry)
            }
          }
        }
        .onFailure {
          DualAppLogStore.add(
              "WARN",
              "Failed to enumerate host data directories for clone storage",
              it,
          )
        }

    return candidates.sumOf(File::sizeRecursively)
  }

  companion object {
    private const val APP_SETTINGS_PREFS = "clone_app_settings"
    private const val KEY_APP_LANGUAGE = "app_language"
    private const val DEFAULT_APP_LANGUAGE = "en"
    private val SUPPORTED_APP_LANGUAGES =
        setOf("en", "hi", "bn", "ur", "fil", "id", "pt-BR", "es-PE", "vi")

    @Volatile private var instance: DualAppEngineManager? = null

    private fun normalizeAppLanguageCode(languageCode: String?): String {
      return languageCode?.takeIf(SUPPORTED_APP_LANGUAGES::contains)
          ?: DEFAULT_APP_LANGUAGE
    }

    fun get(context: Context): DualAppEngineManager {
      return instance
          ?: synchronized(this) {
            instance ?: DualAppEngineManager(context.applicationContext).also { instance = it }
          }
    }
  }
}

private fun CompatibilityProfileModel.toMap(): Map<String, Any?> =
    mapOf(
        "packagePattern" to packagePattern,
        "label" to label,
        "requiresGms" to requiresGms,
        "needsNativeHook" to needsNativeHook,
        "altLaunchFlow" to altLaunchFlow,
        "knownBroken" to knownBroken,
        "knownIssues" to knownIssues,
        "hookFlags" to hookFlags,
    )

private data class CloneReadinessModel(
    val state: String,
    val label: String,
    val hint: String,
)

private fun String?.toNormalizedDisplayName(): String? = this?.trim()?.takeIf { it.isNotEmpty() }

private fun File.sizeRecursively(): Long {
  if (!exists()) {
    return 0L
  }
  if (isFile) {
    return length()
  }
  return listFiles()?.sumOf(File::sizeRecursively) ?: 0L
}
