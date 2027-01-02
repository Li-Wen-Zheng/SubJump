package com.subjump.tablet.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import com.subjump.tablet.network.SharedHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

data class RulesState(
    val version: Int = 1,
    val updatedAt: String = "",
    val isRemote: Boolean = false,
    val checking: Boolean = false,
    val message: String? = null,
    val rolledBackVersion: Int? = null,
)

/**
 * Lightweight YouTube DOM & caption rules manager with:
 * - Built-in offline fallback (`assets/yt-rules-default.json`)
 * - Remote GitHub/CDN JSON hot-update (6h auto-check throttle + manual check)
 * - Schema & version validation
 * - Automatic rollback fuse when a remote rule fails twice consecutively on watch pages
 */
class YouTubeRulesManager(private val context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val activeFile = File(context.filesDir, "yt_rules_active.json")
    private val client = SharedHttpClient.newBuilder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .build()

    private val builtinJson: JSONObject = loadBuiltinJson()
    private var activeJson: JSONObject = loadInitialActiveJson()
    private var consecutiveFailures = 0

    private val _state = MutableStateFlow(buildState(activeJson, isRemote = activeFile.exists()))
    val state: StateFlow<RulesState> = _state.asStateFlow()

    fun currentRulesJson(): JSONObject = activeJson

    private fun loadBuiltinJson(): JSONObject = runCatching {
        val raw = context.assets.open("yt-rules-default.json").bufferedReader().use { it.readText() }
        JSONObject(raw)
    }.getOrElse {
        JSONObject()
            .put("schemaVersion", 1)
            .put("version", 1)
            .put("updatedAt", "builtin")
    }

    private fun loadInitialActiveJson(): JSONObject {
        if (!activeFile.exists()) return builtinJson
        return runCatching {
            val parsed = JSONObject(activeFile.readText())
            val ver = parsed.optInt("version", 0)
            val builtinVer = builtinJson.optInt("version", 1)
            if (isValidRuleSchema(parsed) && ver >= builtinVer && !isBlacklisted(ver)) {
                parsed
            } else {
                activeFile.delete()
                builtinJson
            }
        }.getOrElse {
            activeFile.delete()
            builtinJson
        }
    }

    private fun buildState(
        json: JSONObject,
        isRemote: Boolean,
        checking: Boolean = false,
        message: String? = null,
        rolledBackVersion: Int? = null,
    ): RulesState = RulesState(
        version = json.optInt("version", 1),
        updatedAt = json.optString("updatedAt", ""),
        isRemote = isRemote,
        checking = checking,
        message = message,
        rolledBackVersion = rolledBackVersion,
    )

    private fun isBlacklisted(version: Int): Boolean {
        val raw = prefs.getStringSet(KEY_BLACKLIST, emptySet()).orEmpty()
        return raw.contains(version.toString())
    }

    private fun blacklistVersion(version: Int) {
        val next = prefs.getStringSet(KEY_BLACKLIST, emptySet()).orEmpty().toMutableSet()
        next.add(version.toString())
        prefs.edit().putStringSet(KEY_BLACKLIST, next).apply()
    }

    /**
     * Checks GitHub/jsDelivr for a newer `yt-rules.json`.
     * Returns `true` if a new ruleset was downloaded and activated.
     */
    suspend fun checkForUpdates(force: Boolean = false): Boolean = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val lastCheck = prefs.getLong(KEY_LAST_CHECK_AT, 0L)
        if (!force && now - lastCheck < AUTO_CHECK_INTERVAL_MS) {
            return@withContext false
        }

        _state.value = _state.value.copy(checking = true, message = if (force) "正在检查规则更新…" else null)
        prefs.edit().putLong(KEY_LAST_CHECK_AT, now).apply()

        var fetched: JSONObject? = null
        var lastError: String? = null
        for (url in REMOTE_RULE_URLS) {
            try {
                val req = Request.Builder()
                    .url(url)
                    .header("Accept", "application/json")
                    .header("Cache-Control", "no-cache")
                    .build()
                client.newCall(req).execute().use { resp ->
                    if (resp.isSuccessful) {
                        val body = resp.body?.string().orEmpty()
                        if (body.length in 32..65_536) {
                            val json = JSONObject(body)
                            if (isValidRuleSchema(json)) {
                                fetched = json
                            } else {
                                lastError = "规则格式不兼容"
                            }
                        }
                    } else {
                        lastError = "HTTP ${resp.code}"
                    }
                }
            } catch (e: Exception) {
                lastError = e.message ?: "网络连接失败"
            }
            if (fetched != null) break
        }

        val remote = fetched
        if (remote == null) {
            _state.value = _state.value.copy(
                checking = false,
                message = if (force) "检查失败：${lastError ?: "无法连接更新源"}" else null,
            )
            return@withContext false
        }

        val remoteVer = remote.optInt("version", 0)
        val currentVer = activeJson.optInt("version", 1)
        if (isBlacklisted(remoteVer)) {
            _state.value = _state.value.copy(
                checking = false,
                message = if (force) "远程规则 v$remoteVer 曾触发异常保护，已跳过" else null,
            )
            return@withContext false
        }
        if (remoteVer <= currentVer) {
            _state.value = _state.value.copy(
                checking = false,
                message = if (force) "已是最新规则（v$currentVer）" else null,
            )
            return@withContext false
        }

        // Atomic write to filesDir
        val tmp = File(context.filesDir, "yt_rules_active.json.tmp")
        tmp.writeText(remote.toString())
        if (!tmp.renameTo(activeFile)) {
            activeFile.writeText(remote.toString())
            tmp.delete()
        }
        activeJson = remote
        consecutiveFailures = 0
        _state.value = buildState(
            json = remote,
            isRemote = true,
            checking = false,
            message = "已更新至规则 v$remoteVer（${remote.optString("updatedAt")}）",
        )
        true
    }

    /**
     * Automatic rollback fuse: if a remote hot-updated ruleset fails twice consecutively
     * on watch pages, blacklist that version and restore the built-in fallback immediately.
     */
    fun reportWatchHealth(healthy: Boolean): Boolean {
        if (healthy) {
            consecutiveFailures = 0
            return false
        }
        if (!_state.value.isRemote) return false
        consecutiveFailures += 1
        if (consecutiveFailures >= 2) {
            val badVer = activeJson.optInt("version", 0)
            blacklistVersion(badVer)
            activeFile.delete()
            activeJson = builtinJson
            consecutiveFailures = 0
            _state.value = buildState(
                json = builtinJson,
                isRemote = false,
                message = "检测到规则 v$badVer 异常，已自动回滚至内置规则 v${builtinJson.optInt("version", 1)}",
                rolledBackVersion = badVer,
            )
            return true
        }
        return false
    }

    fun resetToBuiltin(): JSONObject {
        activeFile.delete()
        prefs.edit().remove(KEY_BLACKLIST).apply()
        activeJson = builtinJson
        consecutiveFailures = 0
        _state.value = buildState(
            json = builtinJson,
            isRemote = false,
            message = "已恢复内置默认规则（v${builtinJson.optInt("version", 1)}）",
        )
        return activeJson
    }

    companion object {
        private const val PREFS_NAME = "subjump_yt_rules"
        private const val KEY_LAST_CHECK_AT = "last_check_at"
        private const val KEY_BLACKLIST = "blacklisted_versions"
        private const val AUTO_CHECK_INTERVAL_MS = 6L * 60L * 60L * 1000L

        val REMOTE_RULE_URLS = listOf(
            "https://cdn.jsdelivr.net/gh/Li-Wen-Zheng/SubJump@main/android/rules/yt-rules.json",
            "https://raw.githubusercontent.com/Li-Wen-Zheng/SubJump/main/android/rules/yt-rules.json",
        )

        fun isValidRuleSchema(json: JSONObject): Boolean {
            if (json.optInt("schemaVersion", 0) != 1) return false
            if (json.optInt("version", 0) < 1) return false
            val selectors = json.optJSONObject("selectors") ?: return false
            val video = selectors.optJSONArray("video") ?: return false
            return video.length() > 0
        }
    }
}
