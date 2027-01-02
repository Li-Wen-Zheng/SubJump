package com.subjump.tablet.viewmodel

import com.subjump.tablet.audio.ShadowingRecorder
import com.subjump.tablet.model.PlaybackState
import com.subjump.tablet.model.ShadowingPhase
import com.subjump.tablet.model.ShadowingState
import com.subjump.tablet.model.SubtitleCue
import com.subjump.tablet.webview.YouTubeWebViewController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Coordinates tablet shadowing practice (record -> listen -> original vs. recording A/B comparison)
 * for either the active single cue or the active A-B multi-cue loop range.
 */
internal class ShadowingCoordinator(
    private val scope: CoroutineScope,
    val recorder: ShadowingRecorder,
    private val getPlayback: () -> PlaybackState,
    private val getCues: () -> List<SubtitleCue>,
    private val getPlaybackTimeSec: () -> Double,
    private val getWebController: () -> YouTubeWebViewController?,
    private val seekToCue: (SubtitleCue) -> Unit,
    private val showToast: (String) -> Unit,
) {
    private val _state = MutableStateFlow(ShadowingState())
    val state: StateFlow<ShadowingState> = _state.asStateFlow()

    private var compareJob: Job? = null

    init {
        scope.launch {
            recorder.amplitude.collect { amp ->
                if (_state.value.phase == ShadowingPhase.RECORDING) {
                    _state.update { it.copy(amplitude = amp) }
                }
            }
        }
        scope.launch {
            recorder.elapsedMs.collect { ms ->
                if (_state.value.phase == ShadowingPhase.RECORDING) {
                    _state.update { it.copy(recordingDurationMs = ms) }
                }
            }
        }
    }

    fun resolveTargetRange(): Pair<Int, Int>? {
        val pb = getPlayback()
        val cues = getCues()
        if (cues.isEmpty()) return null
        return if (pb.loopCue && pb.loopCueIndex in cues.indices) {
            val start = pb.loopCueIndex
            val end = pb.effectiveLoopEndIndex.coerceIn(start, cues.lastIndex)
            start to end
        } else {
            val idx = pb.activeCueIndex.takeIf { it in cues.indices } ?: 0
            idx to idx
        }
    }

    private fun rangeKey(videoId: String?, start: Int, end: Int): String =
        "${videoId.orEmpty()}|$start|$end"

    fun togglePanel(open: Boolean? = null) {
        val next = open ?: !_state.value.panelOpen
        if (!next) {
            stopAll()
            _state.update { it.copy(panelOpen = false, error = null) }
            return
        }
        val range = resolveTargetRange()
        if (range == null) {
            showToast("当前视频暂无可跟读字幕")
            return
        }
        val key = rangeKey(getPlayback().videoId, range.first, range.second)
        val keepRecording = _state.value.hasRecording && _state.value.recordedRangeKey == key && recorder.hasValidRecording()
        _state.update {
            it.copy(
                panelOpen = true,
                startCueIndex = range.first,
                endCueIndex = range.second,
                hasRecording = keepRecording,
                error = null,
            )
        }
    }

    fun syncActiveRangeIfIdle() {
        val cur = _state.value
        if (!cur.panelOpen || cur.phase != ShadowingPhase.IDLE) return
        val range = resolveTargetRange() ?: return
        if (cur.startCueIndex == range.first && cur.endCueIndex == range.second) return
        val key = rangeKey(getPlayback().videoId, range.first, range.second)
        _state.update {
            it.copy(
                startCueIndex = range.first,
                endCueIndex = range.second,
                hasRecording = it.hasRecording && it.recordedRangeKey == key && recorder.hasValidRecording(),
            )
        }
    }

    fun startRecording() {
        val range = resolveTargetRange()
        if (range == null) {
            showToast("当前没有可跟读的字幕句")
            return
        }
        compareJob?.cancel()
        recorder.stopPlayback()
        getWebController()?.pause()

        val result = recorder.startRecording()
        if (result.isFailure) {
            val msg = result.exceptionOrNull()?.message ?: "无法启动麦克风录音"
            _state.update { it.copy(phase = ShadowingPhase.IDLE, error = msg) }
            showToast(msg)
            return
        }
        val key = rangeKey(getPlayback().videoId, range.first, range.second)
        _state.update {
            it.copy(
                panelOpen = true,
                phase = ShadowingPhase.RECORDING,
                startCueIndex = range.first,
                endCueIndex = range.second,
                recordingDurationMs = 0L,
                amplitude = 0f,
                hasRecording = false,
                recordedRangeKey = key,
                error = null,
            )
        }
    }

    fun stopRecording() {
        if (_state.value.phase != ShadowingPhase.RECORDING) return
        val elapsed = recorder.stopRecording()
        val valid = elapsed >= 250L && recorder.hasValidRecording()
        _state.update {
            it.copy(
                phase = ShadowingPhase.IDLE,
                recordingDurationMs = elapsed,
                amplitude = 0f,
                hasRecording = valid,
                error = if (valid) null else "录音太短，请重试",
            )
        }
        if (!valid) {
            showToast("录音太短，请再试一次")
        }
    }

    fun playRecording() {
        if (!_state.value.hasRecording || !recorder.hasValidRecording()) {
            showToast("请先录制一句跟读")
            return
        }
        compareJob?.cancel()
        getWebController()?.pause()
        _state.update { it.copy(phase = ShadowingPhase.PLAYING_RECORDING, error = null) }
        recorder.playRecording(
            rate = 1.0f,
            onComplete = {
                _state.update { cur ->
                    if (cur.phase == ShadowingPhase.PLAYING_RECORDING) cur.copy(phase = ShadowingPhase.IDLE) else cur
                }
            },
            onError = { msg ->
                _state.update { it.copy(phase = ShadowingPhase.IDLE, error = msg) }
                showToast(msg)
            },
        )
    }

    /**
     * Plays the YouTube original audio for the target cue/range first, pauses cleanly at its end,
     * and immediately plays the user's recorded take back-to-back for direct shadowing comparison.
     */
    fun playCompareOriginalThenRecording() {
        if (!_state.value.hasRecording || !recorder.hasValidRecording()) {
            showToast("请先录制跟读，再进行原声对比")
            return
        }
        val cues = getCues()
        val cur = _state.value
        val startIdx = cur.startCueIndex.takeIf { it in cues.indices } ?: resolveTargetRange()?.first ?: return
        val endIdx = cur.endCueIndex.takeIf { it in startIdx..cues.lastIndex } ?: startIdx
        val startCue = cues[startIdx]
        val endCue = cues[endIdx]

        compareJob?.cancel()
        recorder.stopPlayback()
        _state.update {
            it.copy(
                phase = ShadowingPhase.PLAYING_ORIGINAL,
                startCueIndex = startIdx,
                endCueIndex = endIdx,
                error = null,
            )
        }

        // Disable loop temporarily only via seek + pause after endCue finishes
        val rate = getPlayback().playbackRate.coerceIn(0.25f, 2.0f)
        val estimatedDurationMs = (((endCue.end - startCue.start).coerceAtLeast(0.6) / rate) * 1000.0).toLong()
        seekToCue(startCue)

        compareJob = scope.launch {
            val startedAt = System.currentTimeMillis()
            val maxWaitMs = (estimatedDurationMs + 2_200L).coerceAtMost(30_000L)
            delay(180L)
            while (isActive) {
                val nowSec = getPlaybackTimeSec()
                val elapsed = System.currentTimeMillis() - startedAt
                if ((nowSec >= endCue.end - 0.05 && elapsed >= 350L) || elapsed >= maxWaitMs) {
                    break
                }
                delay(50L)
            }
            if (!isActive) return@launch
            getWebController()?.pause()
            delay(260L)
            if (!isActive) return@launch
            playRecording()
        }
    }

    fun playOriginalOnly() {
        val cues = getCues()
        val cur = _state.value
        val startIdx = cur.startCueIndex.takeIf { it in cues.indices } ?: resolveTargetRange()?.first ?: return
        val endIdx = cur.endCueIndex.takeIf { it in startIdx..cues.lastIndex } ?: startIdx
        val startCue = cues[startIdx]
        val endCue = cues[endIdx]

        compareJob?.cancel()
        recorder.stopPlayback()
        _state.update {
            it.copy(
                phase = ShadowingPhase.PLAYING_ORIGINAL,
                startCueIndex = startIdx,
                endCueIndex = endIdx,
                error = null,
            )
        }
        val rate = getPlayback().playbackRate.coerceIn(0.25f, 2.0f)
        val estimatedDurationMs = (((endCue.end - startCue.start).coerceAtLeast(0.6) / rate) * 1000.0).toLong()
        seekToCue(startCue)
        compareJob = scope.launch {
            val startedAt = System.currentTimeMillis()
            val maxWaitMs = (estimatedDurationMs + 2_200L).coerceAtMost(30_000L)
            delay(180L)
            while (isActive) {
                val nowSec = getPlaybackTimeSec()
                val elapsed = System.currentTimeMillis() - startedAt
                if ((nowSec >= endCue.end - 0.05 && elapsed >= 350L) || elapsed >= maxWaitMs) {
                    break
                }
                delay(50L)
            }
            if (!isActive) return@launch
            getWebController()?.pause()
            _state.update { stateNow ->
                if (stateNow.phase == ShadowingPhase.PLAYING_ORIGINAL) stateNow.copy(phase = ShadowingPhase.IDLE) else stateNow
            }
        }
    }

    fun stopAll() {
        compareJob?.cancel()
        compareJob = null
        if (recorder.isRecording) recorder.stopRecording()
        recorder.stopPlayback()
        if (_state.value.phase == ShadowingPhase.PLAYING_ORIGINAL) {
            getWebController()?.pause()
        }
        _state.update { it.copy(phase = ShadowingPhase.IDLE, amplitude = 0f) }
    }

    fun resetForVideoChange() {
        stopAll()
        _state.value = ShadowingState()
    }

    fun shutdown() {
        compareJob?.cancel()
        recorder.shutdown()
    }
}
