package com.subjump.tablet.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.sqrt

/**
 * Lightweight on-device shadowing recorder + playback engine for tablet intensive listening.
 * Stores the latest recording in `cacheDir/shadowing/` (AAC/M4A), exposes live mic amplitude
 * for waveform visualization, and negotiates transient AudioFocus cleanly.
 */
class ShadowingRecorder(context: Context) {
    private val appContext = context.applicationContext
    private val cacheDir = File(appContext.cacheDir, "shadowing").apply { mkdirs() }
    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val lock = Any()
    private var recorder: MediaRecorder? = null
    private var player: MediaPlayer? = null
    private var focusRequest: AudioFocusRequest? = null
    private var meterJob: Job? = null
    private var activeFile: File? = null
    private var recordStartMs: Long = 0L

    private val _amplitude = MutableStateFlow(0f)
    val amplitude: StateFlow<Float> = _amplitude.asStateFlow()

    private val _elapsedMs = MutableStateFlow(0L)
    val elapsedMs: StateFlow<Long> = _elapsedMs.asStateFlow()

    @Volatile
    var isRecording: Boolean = false
        private set

    fun hasValidRecording(): Boolean {
        val f = synchronized(lock) { activeFile }
        return f != null && f.exists() && f.length() > 512L
    }

    fun startRecording(): Result<Unit> {
        stopPlayback()
        stopRecordingInternal(discard = true)

        val outFile = File(cacheDir, "shadow_take.m4a")
        runCatching { if (outFile.exists()) outFile.delete() }

        return runCatching {
            requestFocus(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(appContext)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            rec.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioEncodingBitRate(96_000)
                setAudioSamplingRate(44_100)
                setOutputFile(outFile.absolutePath)
                prepare()
                start()
            }
            synchronized(lock) {
                recorder = rec
                activeFile = outFile
                recordStartMs = System.currentTimeMillis()
            }
            isRecording = true
            _elapsedMs.value = 0L
            _amplitude.value = 0f

            meterJob?.cancel()
            meterJob = scope.launch {
                while (isActive && isRecording) {
                    val rawAmp = synchronized(lock) {
                        runCatching { recorder?.maxAmplitude ?: 0 }.getOrDefault(0)
                    }
                    // Sqrt compression gives responsive visual feedback for natural speech volume
                    val normalized = sqrt((rawAmp / 32767.0).coerceIn(0.0, 1.0)).toFloat()
                    _amplitude.value = normalized
                    _elapsedMs.value = (System.currentTimeMillis() - recordStartMs).coerceAtLeast(0L)
                    delay(60L)
                }
            }
        }.onFailure {
            abandonFocus()
            isRecording = false
            _amplitude.value = 0f
        }
    }

    fun stopRecording(): Long {
        val elapsed = if (isRecording) (System.currentTimeMillis() - recordStartMs).coerceAtLeast(0L) else _elapsedMs.value
        stopRecordingInternal(discard = false)
        _elapsedMs.value = elapsed
        return elapsed
    }

    private fun stopRecordingInternal(discard: Boolean) {
        meterJob?.cancel()
        meterJob = null
        isRecording = false
        _amplitude.value = 0f
        val rec = synchronized(lock) {
            val r = recorder
            recorder = null
            r
        }
        if (rec != null) {
            runCatching { rec.stop() }
            runCatching { rec.reset() }
            runCatching { rec.release() }
        }
        if (discard) {
            synchronized(lock) {
                activeFile?.let { runCatching { it.delete() } }
                activeFile = null
            }
        }
        abandonFocus()
    }

    fun playRecording(
        rate: Float = 1.0f,
        onComplete: () -> Unit = {},
        onError: (String) -> Unit = {},
    ) {
        if (isRecording) stopRecording()
        stopPlayback()
        val file = synchronized(lock) { activeFile }
        if (file == null || !file.exists() || file.length() <= 512L) {
            onError("暂无可播放的跟读录音")
            return
        }

        scope.launch {
            val started = runCatching {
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
                        val clamped = rate.coerceIn(0.6f, 1.5f)
                        if (clamped != 1.0f) {
                            playbackParams = playbackParams.setSpeed(clamped)
                        }
                    }
                    setOnCompletionListener { p ->
                        synchronized(lock) {
                            if (player === p) player = null
                        }
                        abandonFocus()
                        runCatching { p.release() }
                        scope.launch(Dispatchers.Main) { onComplete() }
                    }
                    setOnErrorListener { p, _, _ ->
                        synchronized(lock) {
                            if (player === p) player = null
                        }
                        abandonFocus()
                        runCatching { p.release() }
                        scope.launch(Dispatchers.Main) { onError("录音回放失败") }
                        true
                    }
                }
                synchronized(lock) {
                    player?.let { prev ->
                        runCatching {
                            if (prev.isPlaying) prev.stop()
                            prev.release()
                        }
                    }
                    player = mp
                    requestFocus(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                    mp.start()
                }
            }
            if (started.isFailure) {
                abandonFocus()
                withContext(Dispatchers.Main) {
                    onError(started.exceptionOrNull()?.message ?: "无法播放跟读录音")
                }
            }
        }
    }

    fun stopPlayback() {
        val mp = synchronized(lock) {
            val p = player
            player = null
            p
        }
        if (mp != null) {
            runCatching {
                if (mp.isPlaying) mp.stop()
                mp.release()
            }
            abandonFocus()
        }
    }

    suspend fun clearCache() = withContext(Dispatchers.IO) {
        stopRecordingInternal(discard = true)
        stopPlayback()
        cacheDir.listFiles()?.forEach { runCatching { it.delete() } }
        _elapsedMs.value = 0L
    }

    fun shutdown() {
        stopRecordingInternal(discard = true)
        stopPlayback()
        scope.cancel()
    }

    private fun requestFocus(gainType: Int) {
        val am = audioManager ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val req = AudioFocusRequest.Builder(gainType)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .build()
            focusRequest = req
            runCatching { am.requestAudioFocus(req) }
        } else {
            @Suppress("DEPRECATION")
            runCatching { am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, gainType) }
        }
    }

    private fun abandonFocus() {
        val am = audioManager ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { req -> runCatching { am.abandonAudioFocusRequest(req) } }
            focusRequest = null
        } else {
            @Suppress("DEPRECATION")
            runCatching { am.abandonAudioFocus(null) }
        }
    }
}
