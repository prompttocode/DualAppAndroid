package com.hoangnamvu.app.dualappengine

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.util.Locale

@Suppress("DEPRECATION")
fun getPackageInfoCompat(packageManager: PackageManager, packageName: String, flags: Int = 0): PackageInfo? {
  return try {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(flags.toLong()))
    } else {
      packageManager.getPackageInfo(packageName, flags)
    }
  } catch (_: Throwable) {
    null
  }
}

@Suppress("DEPRECATION")
fun getInstalledPackagesCompat(packageManager: PackageManager): List<PackageInfo> {
  return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
    packageManager.getInstalledPackages(PackageManager.PackageInfoFlags.of(0))
  } else {
    packageManager.getInstalledPackages(0)
  }
}

fun iconToDataUri(context: Context, drawable: Drawable?): String {
  if (drawable == null) {
    return ""
  }

  val sizePx = (context.resources.displayMetrics.density * 48).toInt().coerceAtLeast(64)
  val bitmap =
      if (drawable is BitmapDrawable && drawable.bitmap != null) {
        Bitmap.createScaledBitmap(drawable.bitmap, sizePx, sizePx, true)
      } else {
        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        drawable.setBounds(0, 0, sizePx, sizePx)
        drawable.draw(canvas)
        bitmap
      }

  val output = ByteArrayOutputStream()
  bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)
  val encoded = Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)
  return "data:image/png;base64,$encoded"
}

fun buildAbiSummary(applicationInfo: ApplicationInfo?, packageInfo: PackageInfo): String {
  val libDir = applicationInfo?.nativeLibraryDir.orEmpty().lowercase(Locale.US)
  return when {
    libDir.contains("arm64") -> "arm64-v8a"
    libDir.contains("armeabi") -> "armeabi-v7a"
    libDir.contains("x86_64") -> "x86_64"
    libDir.contains("x86") -> "x86"
    packageInfo.applicationInfo?.sourceDir?.contains("arm64", ignoreCase = true) == true -> "arm64-v8a"
    packageInfo.applicationInfo?.sourceDir?.contains("armeabi", ignoreCase = true) == true -> "armeabi-v7a"
    else -> Build.SUPPORTED_ABIS.joinToString(",")
  }
}

fun declaresPermission(context: Context, permission: String): Boolean {
  val packageInfo = getPackageInfoCompat(context.packageManager, context.packageName, PackageManager.GET_PERMISSIONS)
  return packageInfo?.requestedPermissions?.contains(permission) == true
}
