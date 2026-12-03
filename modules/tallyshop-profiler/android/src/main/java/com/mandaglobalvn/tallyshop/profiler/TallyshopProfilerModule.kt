package com.mandaglobalvn.tallyshop.profiler

import com.facebook.hermes.instrumentation.HermesSamplingProfiler
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * TEMPORARY (B-20): Hermes sampling profiler for RELEASE builds, driven from adb without run-as (release apps are not
 * debuggable). Everything lives in the app's external files dir, which adb can read and write:
 *   /sdcard/Android/data/com.mandaglobalvn.tallyshop/files/
 *     profile-startup        flag: present = profile the next cold start; content = seconds before the dump (default 12).
 *                            Deleted when read (one cold start per flag).
 *     profiles/<label>-<epochMs>.json   Hermes sampled trace (Chrome trace-event JSON) — see docs/PROFILING.md.
 * Same calls as React Native's own HermesExecutorFactory: enable() … dumpSampledTraceToFile(path) then disable().
 */
class TallyshopProfilerModule : Module() {
  private var running = false

  private fun baseDir(): File? =
    appContext.reactContext?.let { it.getExternalFilesDir(null) ?: it.filesDir }

  override fun definition() = ModuleDefinition {
    Name("TallyshopProfiler")

    /** Seconds to profile this cold start for (flag file), 0 = no flag. Reads and deletes the flag. */
    Function("takeStartupFlag") {
      val flag = baseDir()?.let { File(it, "profile-startup") } ?: return@Function 0
      if (!flag.exists()) return@Function 0
      val seconds = runCatching { flag.readText().trim().toInt() }.getOrNull()?.takeIf { it in 1..600 } ?: 12
      flag.delete()
      seconds
    }

    /** Starts sampling; "ok", "already" or "error: …". */
    Function("start") {
      if (running) return@Function "already"
      try {
        HermesSamplingProfiler.enable()
        running = true
        "ok"
      } catch (t: Throwable) {
        "error: ${t.javaClass.simpleName}: ${t.message}"
      }
    }

    /** Dumps the samples to profiles/<label>-<epochMs>.json and stops; the absolute path or "error: …". */
    Function("stop") { label: String ->
      if (!running) return@Function "error: not running"
      try {
        val dir = File(baseDir() ?: return@Function "error: no files dir", "profiles").apply { mkdirs() }
        val safe = label.replace(Regex("[^A-Za-z0-9_-]"), "_").take(40).ifEmpty { "profile" }
        val file = File(dir, "$safe-${System.currentTimeMillis()}.json")
        HermesSamplingProfiler.dumpSampledTraceToFile(file.absolutePath)
        HermesSamplingProfiler.disable()
        running = false
        file.absolutePath
      } catch (t: Throwable) {
        "error: ${t.javaClass.simpleName}: ${t.message}"
      }
    }

    Function("isRunning") { running }
  }
}
