package com.hoangnamvu.app.dualappengine

import java.text.SimpleDateFormat
import java.util.ArrayDeque
import java.util.Date
import java.util.Locale

object DualAppLogStore {
  private const val MAX_ENTRIES = 200
  private val formatter = SimpleDateFormat("HH:mm:ss", Locale.US)
  private val entries = ArrayDeque<String>()

  @Synchronized
  fun add(level: String, message: String, throwable: Throwable? = null) {
    val prefix = "[${formatter.format(Date())}] [$level]"
    val line =
        if (throwable != null) {
          "$prefix $message :: ${throwable.javaClass.simpleName}: ${throwable.message}"
        } else {
          "$prefix $message"
        }

    if (entries.size >= MAX_ENTRIES) {
      entries.removeFirst()
    }
    entries.addLast(line)
  }

  @Synchronized
  fun snapshot(): List<String> = entries.toList()
}
