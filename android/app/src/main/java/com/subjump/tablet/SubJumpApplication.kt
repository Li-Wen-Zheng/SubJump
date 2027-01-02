package com.subjump.tablet

import android.app.ActivityManager
import android.app.Application
import android.content.Context
import android.os.Build
import android.os.Process
import com.subjump.tablet.webview.GeckoRuntimeSingleton
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Pre-warms GeckoRuntime + YouTube Home session and DNS/TLS connection at process creation
 * ONLY in the main app process (GeckoView spawns :tab*, :gpu, and :crashhelper child processes
 * that also instantiate Application — calling GeckoRuntime.create() from a child process terminates the app).
 */
class SubJumpApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        if (isMainProcess()) {
            // Warm DNS + TLS handshake concurrently in background while GeckoRuntime boots
            thread(name = "yt-preconnect", isDaemon = true) {
                runCatching {
                    val conn = URL("https://www.youtube.com/generate_204").openConnection() as HttpURLConnection
                    conn.requestMethod = "HEAD"
                    conn.connectTimeout = 2500
                    conn.readTimeout = 2500
                    conn.connect()
                    conn.disconnect()
                }
            }
            GeckoRuntimeSingleton.prewarmAndLoadHome(this)
        }
    }

    private fun isMainProcess(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return getProcessName() == packageName
        }
        val pid = Process.myPid()
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
        return am.runningAppProcesses?.firstOrNull { it.pid == pid }?.processName == packageName
    }
}
