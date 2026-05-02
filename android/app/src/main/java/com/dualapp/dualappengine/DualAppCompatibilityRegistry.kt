package com.hoangnamvu.app.dualappengine

import java.util.Locale

data class CompatibilityProfileModel(
    val packagePattern: String,
    val label: String,
    val requiresGms: Boolean = false,
    val needsNativeHook: Boolean = false,
    val altLaunchFlow: Boolean = false,
    val knownBroken: Boolean = false,
    val knownIssues: List<String> = emptyList(),
    val hookFlags: List<String> = emptyList(),
)

object DualAppCompatibilityRegistry {
  private val fallbackProfile =
      CompatibilityProfileModel(
          packagePattern = "*",
          label = "General Android App",
          knownIssues =
              listOf(
                  "Compatibility is best-effort. Banking, DRM-heavy, and Play Integrity apps are likely to fail.",
              ),
          hookFlags = listOf("sandboxStorage", "notificationIsolation"),
      )

  private val profiles =
      listOf(
          CompatibilityProfileModel(
              packagePattern = "com.whatsapp",
              label = "WhatsApp",
              needsNativeHook = true,
              hookFlags = listOf("contacts", "camera", "notificationProxy"),
              knownIssues = listOf("Google Drive backup is not bundled in v1."),
          ),
          CompatibilityProfileModel(
              packagePattern = "org.telegram.*",
              label = "Telegram",
              needsNativeHook = true,
              hookFlags = listOf("notificationProxy", "mediaCacheIsolation"),
          ),
          CompatibilityProfileModel(
              packagePattern = "com.facebook.*",
              label = "Facebook Family",
              requiresGms = true,
              needsNativeHook = true,
              hookFlags = listOf("webViewIsolation", "shortcutRouting", "notificationProxy"),
              knownIssues =
                  listOf("Login flows that depend on Play Services can be unstable without GMS."),
          ),
          CompatibilityProfileModel(
              packagePattern = "com.instagram.android",
              label = "Instagram",
              requiresGms = true,
              needsNativeHook = true,
              hookFlags = listOf("camera", "webViewIsolation", "notificationProxy"),
          ),
          CompatibilityProfileModel(
              packagePattern = "com.zhiliaoapp.musically",
              label = "TikTok",
              requiresGms = true,
              needsNativeHook = true,
              hookFlags = listOf("camera", "webViewIsolation", "mediaCacheIsolation"),
          ),
          CompatibilityProfileModel(
              packagePattern = "com.zing.zalo",
              label = "Zalo",
              needsNativeHook = true,
              hookFlags = listOf("contacts", "camera", "notificationProxy"),
          ),
          CompatibilityProfileModel(
              packagePattern = "com.google.*",
              label = "Google Apps",
              requiresGms = true,
              knownBroken = true,
              knownIssues =
                  listOf("Google apps usually need bundled GMS/GSF inside the virtual container."),
              hookFlags = listOf("gmsProxy"),
          ),
          CompatibilityProfileModel(
              packagePattern = "com.android.chrome",
              label = "WebView Heavy Browser",
              needsNativeHook = true,
              hookFlags = listOf("webViewIsolation", "processIsolation"),
              knownIssues = listOf("Large WebView cache may grow quickly across many clones."),
          ),
          CompatibilityProfileModel(
              packagePattern = "bank:*",
              label = "Banking / High Security",
              knownBroken = true,
              knownIssues =
                  listOf("Apps with Play Integrity, root checks, or secure hardware checks are out of scope for v1."),
              hookFlags = listOf("secureEnvWarning"),
          ),
      )

  fun resolve(packageName: String): CompatibilityProfileModel {
    return profiles.firstOrNull { matches(it.packagePattern, packageName) } ?: fallbackProfile
  }

  fun listAll(): List<CompatibilityProfileModel> = profiles + fallbackProfile

  private fun matches(pattern: String, packageName: String): Boolean {
    if (pattern == "*") {
      return true
    }
    if (pattern == "bank:*") {
      val lowered = packageName.lowercase(Locale.US)
      return lowered.contains("bank") || lowered.contains("finance") || lowered.contains("wallet")
    }
    return if (pattern.endsWith("*")) {
      packageName.startsWith(pattern.removeSuffix("*"))
    } else {
      packageName == pattern
    }
  }
}
