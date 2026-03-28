package com.dualapp.dualappengine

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

  fun listCloneableApps(): List<Map<String, Any?>> {
    val clonesByPackage =
        stateStore.listClones().groupingBy { it.packageName }.eachCount()

    return getInstalledPackagesCompat(packageManager)
        .asSequence()
        .filter { it.packageName != appContext.packageName }
        .filter { packageManager.getLaunchIntentForPackage(it.packageName) != null }
        .map { packageInfo ->
          val profile = DualAppCompatibilityRegistry.resolve(packageInfo.packageName)
          mapOf(
              "package" to packageInfo.packageName,
              "label" to packageInfo.applicationInfo.loadLabel(packageManager).toString(),
              "version" to (packageInfo.versionName ?: "0"),
              "icon" to iconToDataUri(appContext, packageInfo.applicationInfo.loadIcon(packageManager)),
              "sourceType" to "host",
              "splitApk" to !(packageInfo.applicationInfo.splitSourceDirs.isNullOrEmpty()),
              "abi" to buildAbiSummary(packageInfo.applicationInfo, packageInfo),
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

    val record =
        ImportedAppRecord(
            packageName = packageInfo.packageName,
            displayName = packageInfo.applicationInfo.loadLabel(packageManager).toString(),
            icon = iconToDataUri(appContext, packageInfo.applicationInfo.loadIcon(packageManager)),
            versionName = packageInfo.versionName ?: "0",
            sourceType = "host",
            sourceRef = packageInfo.packageName,
            splitApk = !(packageInfo.applicationInfo.splitSourceDirs.isNullOrEmpty()),
            abi = buildAbiSummary(packageInfo.applicationInfo, packageInfo),
            importedAt = System.currentTimeMillis(),
            lastSyncedAt = System.currentTimeMillis(),
        )

    stateStore.saveImportedApp(record)
    stateStore.updateLastError(null)
    DualAppLogStore.add("INFO", "Imported host package ${record.packageName}")
    return importedToMap(record)
  }

  fun importApk(rawPath: String): Map<String, Any?> {
    val resolved = resolveApkInput(appContext, rawPath)
    val packageInfo = resolved.packageInfo
    val archiveInfo = packageInfo.applicationInfo.apply { sourceDir = resolved.installPath; publicSourceDir = resolved.installPath }
    val record =
        ImportedAppRecord(
            packageName = packageInfo.packageName,
            displayName = archiveInfo.loadLabel(packageManager).toString(),
            icon = iconToDataUri(appContext, archiveInfo.loadIcon(packageManager)),
            versionName = packageInfo.versionName ?: "0",
            sourceType = "apk",
            sourceRef = resolved.originalPath,
            splitApk = resolved.splitApk,
            abi = buildAbiSummary(packageInfo.applicationInfo, packageInfo),
            importedAt = System.currentTimeMillis(),
            lastSyncedAt = System.currentTimeMillis(),
        )

    stateStore.saveImportedApp(record)
    stateStore.updateLastError(null)
    DualAppLogStore.add(
        "INFO",
        "Imported APK source ${record.packageName} from ${record.sourceRef}",
    )
    if (record.splitApk) {
      DualAppLogStore.add(
          "WARN",
          "Split APK source detected for ${record.packageName}. v1 installs the base APK path and may need manual compatibility fixes.",
      )
    }
    return importedToMap(record)
  }

  fun createClone(packageName: String): Map<String, Any?> {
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
    val clone =
        CloneRecord(
            instanceId = UUID.randomUUID().toString(),
            packageName = imported.packageName,
            virtualUserId = virtualUserId,
            displayName = "${imported.displayName} #$cloneOrdinal",
            icon = imported.icon,
            state = "ready",
            createdAt = System.currentTimeMillis(),
            lastLaunchAt = null,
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
                "name" to Manifest.permission.REQUEST_INSTALL_PACKAGES,
                "granted" to packageManager.canRequestPackageInstalls(),
                "kind" to "special",
            ),
            mapOf(
                "name" to Manifest.permission.POST_NOTIFICATIONS,
                "granted" to
                    (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                        ContextCompat.checkSelfPermission(appContext, Manifest.permission.POST_NOTIFICATIONS) ==
                            PackageManager.PERMISSION_GRANTED),
                "kind" to "runtime",
            ),
            mapOf(
                "name" to Manifest.permission.READ_MEDIA_IMAGES,
                "granted" to
                    (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                        ContextCompat.checkSelfPermission(appContext, Manifest.permission.READ_MEDIA_IMAGES) ==
                            PackageManager.PERMISSION_GRANTED),
                "kind" to "runtime",
            ),
        )

    val profile =
        clone?.let { DualAppCompatibilityRegistry.resolve(it.packageName).toMap() }
            ?: imported?.let { DualAppCompatibilityRegistry.resolve(it.packageName).toMap() }

    val warnings = mutableListOf<String>()
    if (imported?.splitApk == true) {
      warnings.add("Split APK source is imported in base-only mode. Complex bundles may still fail.")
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
      "apk" -> {
        val installTarget = resolveStoredApkInstallPath(imported.sourceRef)
        BlackBoxCore.get().installPackageAsUser(File(installTarget), virtualUserId)
      }
      else -> InstallResult().installError("Unsupported source type: ${imported.sourceType}")
    }
  }

  private fun resolveStoredApkInstallPath(sourceRef: String): String {
    val source = File(sourceRef)
    return if (source.isDirectory) {
      resolveApkInput(appContext, sourceRef).installPath
    } else {
      source.absolutePath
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
    return mapOf(
        "instanceId" to clone.instanceId,
        "packageName" to clone.packageName,
        "virtualUserId" to clone.virtualUserId,
        "displayName" to clone.displayName,
        "icon" to clone.icon,
        "state" to clone.state,
        "createdAt" to clone.createdAt.toDouble(),
        "lastLaunchAt" to clone.lastLaunchAt?.toDouble(),
        "compatFlags" to clone.compatFlags,
        "sourceType" to clone.sourceType,
        "compatibilityProfile" to DualAppCompatibilityRegistry.resolve(clone.packageName).toMap(),
    )
  }

  companion object {
    @Volatile private var instance: DualAppEngineManager? = null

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
