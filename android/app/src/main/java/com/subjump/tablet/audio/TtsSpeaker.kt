package com.subjump.tablet.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.speech.tts.TextToSpeech
import com.subjump.tablet.network.SharedHttpClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.File
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

/**
 * Multi-tier pronunciation engine built for Chinese & global Android tablets:
 * 1. Disk-cached online human/neural MP3 audio (Youdao dictvoice for words/short phrases,
 *    Google Translate TTS for sentences & fallback) played via MediaPlayer with USAGE_MEDIA.
 * 2. System Android TextToSpeech (unblocked via AndroidManifest <queries> TTS_SERVICE)
 *    as zero-latency offline fallback whenever network audio is unavailable.
 */
class TtsSpeaker(context: Context) {
    private val appContext = context.applicationContext
    private val cacheDir = File(appContext.cacheDir, "tts_audio").apply { mkdirs() }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val playGeneration = AtomicLong(0L)

    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    private var activeFocusRequest: AudioFocusRequest? = null

    private val httpClient = SharedHttpClient.newBuilder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    @Volatile
    private var ttsReady = false
    @Volatile
    private var ttsInitFailed = false
    @Volatile
    private var ttsHasEnglish = false
    private var tts: TextToSpeech? = null

    private val playerLock = Any()
    private var mediaPlayer: MediaPlayer? = null
    private var activeJob: Job? = null

    init {
        initSystemTts()
    }

    private fun initSystemTts() {
        runCatching {
            tts = TextToSpeech(appContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    val usRes = tts?.setLanguage(Locale.US)
                    val ok = usRes != TextToSpeech.LANG_MISSING_DATA && usRes != TextToSpeech.LANG_NOT_SUPPORTED
                    if (ok) {
                        ttsHasEnglish = true
                    } else {
                        val ukRes = tts?.setLanguage(Locale.UK)
                        val ukOk = ukRes != TextToSpeech.LANG_MISSING_DATA && ukRes != TextToSpeech.LANG_NOT_SUPPORTED
                        if (ukOk) {
                            ttsHasEnglish = true
                        } else {
                            val enRes = tts?.setLanguage(Locale.ENGLISH)
                            ttsHasEnglish = enRes != TextToSpeech.LANG_MISSING_DATA && enRes != TextToSpeech.LANG_NOT_SUPPORTED
                        }
                    }
                    ttsReady = true
                } else {
                    ttsInitFailed = true
                }
            }
        }.onFailure {
            ttsInitFailed = true
        }
    }

    /**
     * Speaks a word, phrase, or sentence asynchronously.
     * Invokes [onError] on main/caller thread only if ALL tiers (online audio + system TTS) fail.
     */
    fun speak(
        text: String,
        rate: Float = 0.95f,
        onError: ((String) -> Unit)? = null,
    ): String? {
        val clean = normalizeForSpeech(text)
        if (clean.isEmpty()) return null

        val gen = playGeneration.incrementAndGet()
        activeJob?.cancel()
        stopAudioLocked()

        activeJob = scope.launch {
            // 1. Try disk-cached or freshly fetched online studio/neural MP3 first (crisp US audio on all ROMs)
            val audioFile = resolveAudioFile(clean)
            if (gen != playGeneration.get()) return@launch
            if (audioFile != null && playMp3File(audioFile, rate, gen)) {
                return@launch
            }

            // 2. Fallback to Android system TextToSpeech (offline-capable)
            if (gen != playGeneration.get()) return@launch
            val sysErr = speakWithSystemTts(clean, rate)
            if (sysErr != null && onError != null) {
                withContext(Dispatchers.Main) {
                    onError(sysErr)
                }
            }
        }
        return null
    }

    private fun resolveAudioFile(clean: String): File? {
        val key = sha1Hex("v2|$clean")
        val target = File(cacheDir, "$key.mp3")
        if (target.exists() && target.length() > 512L) {
            target.setLastModified(System.currentTimeMillis())
            return target
        }

        val urls = buildCandidateAudioUrls(clean)
        for (url in urls) {
            val bytes = downloadAudioBytes(url)
            if (bytes != null && bytes.size > 512) {
                runCatching {
                    val tmp = File(cacheDir, "$key.tmp")
                    tmp.writeBytes(bytes)
                    if (!tmp.renameTo(target)) {
                        target.writeBytes(bytes)
                        tmp.delete()
                    }
                    pruneCacheIfNeeded()
                }
                if (target.exists() && target.length() > 512L) {
                    return target
                }
            }
        }
        return null
    }

    private fun buildCandidateAudioUrls(clean: String): List<String> {
        val encoded = Uri.encode(clean)
        val wordCount = clean.split(Regex("\\s+")).count { it.isNotBlank() }
        val isShortWordOrPhrase = wordCount <= 3 && clean.length <= 42 && !clean.contains('\'')
        val lang = detectSpeechLang(clean)
        val googleUrl = "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=$lang&q=$encoded"
        val youdaoUrl = "https://dict.youdao.com/dictvoice?audio=$encoded&type=2"
        val googleBackup = "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=$lang&q=$encoded"

        return if (lang == "en" && isShortWordOrPhrase) {
            listOf(youdaoUrl, googleUrl, googleBackup)
        } else if (lang == "en") {
            listOf(googleUrl, googleBackup, youdaoUrl)
        } else {
            listOf(googleUrl, googleBackup)
        }
    }

    private fun downloadAudioBytes(url: String): ByteArray? {
        return runCatching {
            val req = Request.Builder()
                .url(url)
                .header(
                    "User-Agent",
                    "Mozilla/5.0 (Linux; Android 14; Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                )
                .header("Accept", "audio/mpeg, audio/*;q=0.9, */*;q=0.5")
                .get()
                .build()
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use null
                val ct = resp.header("Content-Type").orEmpty().lowercase()
                if (ct.contains("text/html") || ct.contains("application/json")) return@use null
                val bytes = resp.body?.bytes() ?: return@use null
                if (bytes.size <= 512) null else bytes
            }
        }.getOrNull()
    }

    private fun playMp3File(file: File, rate: Float, gen: Long): Boolean {
        return runCatching {
            val mp = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                setDataSource(file.absolutePath)
                prepare()
                runCatching {
                    val clamped = rate.coerceIn(0.65f, 1.5f)
                    if (clamped != 1.0f) {
                        playbackParams = playbackParams.setSpeed(clamped)
                    }
                }
                setOnCompletionListener { player ->
                    synchronized(playerLock) {
                        if (mediaPlayer === player) {
                            mediaPlayer = null
                        }
                    }
                    abandonAudioFocus()
                    runCatching { player.release() }
                }
                setOnErrorListener { player, _, _ ->
                    synchronized(playerLock) {
                        if (mediaPlayer === player) {
                            mediaPlayer = null
                        }
                    }
                    abandonAudioFocus()
                    runCatching { player.release() }
                    true
                }
            }
            synchronized(playerLock) {
                if (gen != playGeneration.get()) {
                    runCatching { mp.release() }
                    return false
                }
                mediaPlayer?.let { prev ->
                    runCatching {
                        if (prev.isPlaying) prev.stop()
                        prev.release()
                    }
                }
                mediaPlayer = mp
                requestAudioFocus()
                mp.start()
            }
            true
        }.getOrDefault(false)
    }

    private fun speakWithSystemTts(clean: String, rate: Float): String? {
        if (ttsInitFailed) return "朗读失败：当前网络不可用且系统未启用文字转语音引擎"
        if (!ttsReady) return "朗读失败：请检查网络连接或系统语音引擎"
        val engine = tts ?: return "朗读失败：系统语音引擎不可用"
        val lang = detectSpeechLang(clean)
        if (lang == "en" && !ttsHasEnglish) {
            return "离线状态下未检测到系统英语语音包，联网后可自动使用在线真人发音"
        }
        if (lang == "zh-CN") {
            engine.setLanguage(Locale.SIMPLIFIED_CHINESE)
        } else if (lang == "ja") {
            engine.setLanguage(Locale.JAPANESE)
        } else {
            engine.setLanguage(Locale.US)
        }
        engine.setSpeechRate(rate.coerceIn(0.5f, 1.8f))
        val rc = engine.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "subjump_${System.currentTimeMillis()}")
        return if (rc == TextToSpeech.ERROR) "朗读失败，请检查网络连接或系统音量" else null
    }

    private fun requestAudioFocus() {
        val am = audioManager ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .build()
            activeFocusRequest = req
            runCatching { am.requestAudioFocus(req) }
        } else {
            @Suppress("DEPRECATION")
            runCatching {
                am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
            }
        }
    }

    private fun abandonAudioFocus() {
        val am = audioManager ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            activeFocusRequest?.let { req ->
                runCatching { am.abandonAudioFocusRequest(req) }
            }
            activeFocusRequest = null
        } else {
            @Suppress("DEPRECATION")
            runCatching { am.abandonAudioFocus(null) }
        }
    }

    private fun stopAudioLocked() {
        synchronized(playerLock) {
            mediaPlayer?.let { mp ->
                runCatching {
                    if (mp.isPlaying) mp.stop()
                    mp.release()
                }
            }
            mediaPlayer = null
        }
        abandonAudioFocus()
        runCatching { tts?.stop() }
    }

    suspend fun clearAudioCache() = withContext(Dispatchers.IO) {
        stopAudioLocked()
        cacheDir.listFiles()?.forEach { runCatching { it.delete() } }
    }

    private fun pruneCacheIfNeeded() {
        val files = cacheDir.listFiles { f -> f.isFile && f.name.endsWith(".mp3") } ?: return
        var total = 0L
        for (f in files) total += f.length()
        if (total <= MAX_CACHE_BYTES) return
        files.sortBy { it.lastModified() }
        for (f in files) {
            if (total <= TARGET_CACHE_BYTES) break
            val len = f.length()
            if (f.delete()) total -= len
        }
    }

    fun shutdown() {
        playGeneration.incrementAndGet()
        activeJob?.cancel()
        stopAudioLocked()
        ttsReady = false
        runCatching { tts?.shutdown() }
        tts = null
        scope.cancel()
    }

    companion object {
        private const val MAX_CACHE_BYTES = 16L * 1024L * 1024L
        private const val TARGET_CACHE_BYTES = 10L * 1024L * 1024L

        internal fun normalizeForSpeech(raw: String): String {
            return raw
                .replace(Regex("\\s+"), " ")
                .trim()
                .trim('"', '\'', '“', '”', '‘', '’', '(', ')', '[', ']', '{', '}')
                .take(260)
        }

        internal fun detectSpeechLang(text: String): String {
            var cjk = 0
            var jp = 0
            for (ch in text) {
                when {
                    ch in '\u3040'..'\u30FF' -> jp++
                    ch in '\u4E00'..'\u9FFF' -> cjk++
                }
            }
            return when {
                jp > 0 -> "ja"
                cjk > text.length / 4 -> "zh-CN"
                else -> "en"
            }
        }

        private fun sha1Hex(input: String): String {
            val digest = MessageDigest.getInstance("SHA-1").digest(input.toByteArray(Charsets.UTF_8))
            val sb = StringBuilder(digest.size * 2)
            for (b in digest) {
                sb.append(String.format("%02x", b))
            }
            return sb.toString()
        }
    }
}
