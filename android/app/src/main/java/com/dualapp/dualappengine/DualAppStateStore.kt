package com.hoangnamvu.app.dualappengine

import android.content.Context
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

data class ImportedAppRecord(
    val packageName: String,
    val displayName: String,
    val icon: String,
    val versionName: String,
    val sourceType: String,
    val sourceRef: String,
    val splitApk: Boolean,
    val abi: String,
    val importedAt: Long,
    val lastSyncedAt: Long,
)

data class CloneRecord(
    val instanceId: String,
    val packageName: String,
    val virtualUserId: Int,
    val displayName: String,
    val icon: String,
    val state: String,
    val createdAt: Long,
    val lastLaunchAt: Long?,
    val runtimePreparedAt: Long?,
    val compatFlags: List<String>,
    val sourceType: String,
)

private data class PersistedState(
    val nextVirtualUserId: Int,
    val importedApps: List<ImportedAppRecord>,
    val clones: List<CloneRecord>,
    val lastError: String?,
)

class DualAppStateStore(context: Context) {
  private val stateFile = File(context.filesDir, "dualapp/state.json")
  private val lock = Any()
  @Volatile private var cache: PersistedState? = null

  fun listImportedApps(): List<ImportedAppRecord> = readState().importedApps.sortedBy { it.displayName.lowercase() }

  fun getImportedApp(packageName: String): ImportedAppRecord? =
      readState().importedApps.firstOrNull { it.packageName == packageName }

  fun saveImportedApp(record: ImportedAppRecord) {
    mutateState { state ->
      val filtered = state.importedApps.filterNot { it.packageName == record.packageName }
      state.copy(importedApps = filtered + record)
    }
  }

  fun listClones(): List<CloneRecord> = readState().clones.sortedByDescending { it.createdAt }

  fun findClone(instanceId: String): CloneRecord? =
      readState().clones.firstOrNull { it.instanceId == instanceId }

  fun upsertClone(record: CloneRecord) {
    mutateState { state ->
      val filtered = state.clones.filterNot { it.instanceId == record.instanceId }
      state.copy(clones = filtered + record)
    }
  }

  fun removeClone(instanceId: String): CloneRecord? {
    var removed: CloneRecord? = null
    mutateState { state ->
      val kept = mutableListOf<CloneRecord>()
      state.clones.forEach { clone ->
        if (clone.instanceId == instanceId) {
          removed = clone
        } else {
          kept.add(clone)
        }
      }
      state.copy(clones = kept)
    }
    return removed
  }

  fun allocateVirtualUserId(existingUserIds: Set<Int>): Int {
    var selected = readState().nextVirtualUserId.coerceAtLeast(1)
    while (existingUserIds.contains(selected)) {
      selected += 1
    }
    mutateState { state -> state.copy(nextVirtualUserId = selected + 1) }
    return selected
  }

  fun updateLastError(message: String?) {
    mutateState { state -> state.copy(lastError = message) }
  }

  fun getLastError(): String? = readState().lastError

  private fun readState(): PersistedState {
    cache?.let { return it }
    synchronized(lock) {
      cache?.let { return it }
      val state = readStateFromDisk()
      cache = state
      return state
    }
  }

  private fun mutateState(transform: (PersistedState) -> PersistedState) {
    synchronized(lock) {
      val updated = transform(readStateFromDisk())
      writeState(updated)
      cache = updated
    }
  }

  private fun readStateFromDisk(): PersistedState {
    return try {
      if (!stateFile.exists()) {
        PersistedState(1, emptyList(), emptyList(), null)
      } else {
        val payload = JSONObject(stateFile.readText())
        PersistedState(
            nextVirtualUserId = payload.optInt("nextVirtualUserId", 1),
            importedApps = payload.optJSONArray("importedApps").toImportedApps(),
            clones = payload.optJSONArray("clones").toClones(),
            lastError = payload.optString("lastError").takeIf { it.isNotBlank() },
        )
      }
    } catch (error: Throwable) {
      DualAppLogStore.add("ERROR", "Failed to read state file", error)
      PersistedState(1, emptyList(), emptyList(), error.message)
    }
  }

  private fun writeState(state: PersistedState) {
    val payload =
        JSONObject()
            .put("nextVirtualUserId", state.nextVirtualUserId)
            .put("importedApps", JSONArray().apply { state.importedApps.forEach { put(it.toJson()) } })
            .put("clones", JSONArray().apply { state.clones.forEach { put(it.toJson()) } })
            .put("lastError", state.lastError ?: JSONObject.NULL)

    stateFile.parentFile?.mkdirs()
    stateFile.writeText(payload.toString())
  }
}

private fun ImportedAppRecord.toJson(): JSONObject =
    JSONObject()
        .put("packageName", packageName)
        .put("displayName", displayName)
        .put("icon", icon)
        .put("versionName", versionName)
        .put("sourceType", sourceType)
        .put("sourceRef", sourceRef)
        .put("splitApk", splitApk)
        .put("abi", abi)
        .put("importedAt", importedAt)
        .put("lastSyncedAt", lastSyncedAt)

private fun CloneRecord.toJson(): JSONObject =
    JSONObject()
        .put("instanceId", instanceId)
        .put("packageName", packageName)
        .put("virtualUserId", virtualUserId)
        .put("displayName", displayName)
        .put("icon", icon)
        .put("state", state)
        .put("createdAt", createdAt)
        .put("lastLaunchAt", lastLaunchAt ?: JSONObject.NULL)
        .put("runtimePreparedAt", runtimePreparedAt ?: JSONObject.NULL)
        .put("compatFlags", JSONArray().apply { compatFlags.forEach { put(it) } })
        .put("sourceType", sourceType)

private fun JSONArray?.toImportedApps(): List<ImportedAppRecord> {
  if (this == null) {
    return emptyList()
  }

  return buildList(length()) {
    for (index in 0 until length()) {
      val item = optJSONObject(index) ?: continue
      add(
          ImportedAppRecord(
              packageName = item.optString("packageName"),
              displayName = item.optString("displayName"),
              icon = item.optString("icon"),
              versionName = item.optString("versionName"),
              sourceType = item.optString("sourceType"),
              sourceRef = item.optString("sourceRef"),
              splitApk = item.optBoolean("splitApk"),
              abi = item.optString("abi"),
              importedAt = item.optLong("importedAt"),
              lastSyncedAt = item.optLong("lastSyncedAt"),
          ),
      )
    }
  }
}

private fun JSONArray?.toClones(): List<CloneRecord> {
  if (this == null) {
    return emptyList()
  }

  return buildList(length()) {
    for (index in 0 until length()) {
      val item = optJSONObject(index) ?: continue
      val flags = buildList<String> {
        val raw = item.optJSONArray("compatFlags")
        for (flagIndex in 0 until (raw?.length() ?: 0)) {
          raw?.optString(flagIndex)?.takeIf { it.isNotBlank() }?.let(::add)
        }
      }
      add(
          CloneRecord(
              instanceId = item.optString("instanceId"),
              packageName = item.optString("packageName"),
              virtualUserId = item.optInt("virtualUserId"),
              displayName = item.optString("displayName"),
              icon = item.optString("icon"),
              state = item.optString("state"),
              createdAt = item.optLong("createdAt"),
              lastLaunchAt =
                  if (item.isNull("lastLaunchAt")) {
                    null
                  } else {
                    item.optLong("lastLaunchAt")
                  },
              runtimePreparedAt =
                  if (item.isNull("runtimePreparedAt")) {
                    null
                  } else {
                    item.optLong("runtimePreparedAt")
                  },
              compatFlags = flags,
              sourceType = item.optString("sourceType"),
          ),
      )
    }
  }
}
