package expo.modules.tinplayernative

import android.content.Context
import android.content.Intent
import android.app.NotificationManager
import android.media.AudioManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.media.midi.MidiDevice
import android.media.midi.MidiDeviceInfo
import android.media.midi.MidiManager
import android.media.midi.MidiReceiver
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import java.util.concurrent.ConcurrentHashMap
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.io.BufferedInputStream
import java.io.File
import java.util.UUID

private const val MAX_TRACKS = 16

/** Render one hardware-sized quantum while AudioTrack maintains its independently configured queue. */
private class FluidSynthEngine(
  private val sampleRate: Int,
  private val renderFramesPerBurst: Int,
  private val targetBufferFrames: Int
) {
  @Volatile private var running = false
  @Volatile private var masterVolumePercent = 100
  private var track: AudioTrack? = null
  private var renderThread: Thread? = null

  @Synchronized
  fun start(): Boolean {
    if (running) return true
    if (renderThread?.isAlive == true) return false
    val minBytes = AudioTrack.getMinBufferSize(
      sampleRate,
      AudioFormat.CHANNEL_OUT_STEREO,
      AudioFormat.ENCODING_PCM_16BIT
    )
    if (minBytes <= 0) return false
    val builder = AudioTrack.Builder()
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_GAME)
          .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
          .build()
      )
      .setAudioFormat(
        AudioFormat.Builder()
          .setSampleRate(sampleRate)
          .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
          .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
          .build()
      )
      .setBufferSizeInBytes(minBytes)
      .setTransferMode(AudioTrack.MODE_STREAM)
    if (Build.VERSION.SDK_INT >= 26) builder.setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
    val created = try { builder.build() } catch (_: Throwable) { return false }
    if (created.state != AudioTrack.STATE_INITIALIZED) {
      created.release()
      return false
    }
    if (Build.VERSION.SDK_INT >= 23) created.setBufferSizeInFrames(targetBufferFrames.coerceIn(64, 2_048))
    return try {
      if (!FluidSynthJni.initialize(sampleRate)) { created.release(); return false }
      track = created
      running = true
      created.play()
      renderThread = Thread({ renderLoop(created) }, "TinPlayer-Audio").apply {
        start()
      }
      true
    } catch (_: Throwable) {
      running = false
      track = null
      renderThread = null
      try { created.release() } catch (_: Throwable) {}
      false
    }
  }

  private fun renderLoop(output: AudioTrack) {
    val renderFrames = renderFramesPerBurst.coerceIn(64, 512)
    val buffer = ByteBuffer.allocateDirect(renderFrames * 2 * 2).order(ByteOrder.nativeOrder())
    val samples = buffer.asShortBuffer()
    try {
      Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
      while (running) {
        buffer.clear()
        if (!FluidSynthJni.render(buffer, renderFrames)) break
        val gain = masterVolumePercent.coerceIn(0, 100) / 100f
        if (gain < 1f) {
          for (sampleIndex in 0 until renderFrames * 2) {
            samples.put(sampleIndex, (samples.get(sampleIndex) * gain).toInt().toShort())
          }
        }
        var writtenTotal = 0
        while (running && writtenTotal < buffer.capacity()) {
          val written = output.write(buffer, buffer.capacity() - writtenTotal, AudioTrack.WRITE_BLOCKING)
          if (written <= 0) break
          writtenTotal += written
        }
        if (writtenTotal < buffer.capacity()) break
      }
    } catch (_: Throwable) {
      // The stream may be interrupted by Android when the route/device changes.
    } finally {
      synchronized(this) {
        running = false
        if (track === output) {
          track = null
          if (renderThread === Thread.currentThread()) renderThread = null
          try { output.release() } catch (_: Throwable) {}
        }
      }
    }
  }

  fun noteOn(channel: Int, note: Int, velocity: Int) { FluidSynthJni.noteOn(channel, note, velocity) }
  fun isRunning() = running
  fun noteOff(channel: Int, note: Int) { FluidSynthJni.noteOff(channel, note) }
  fun controlChange(channel: Int, control: Int, value: Int) { FluidSynthJni.controlChange(channel, control, value) }
  fun programChange(channel: Int, program: Int) { FluidSynthJni.programChange(channel, program) }
  fun configureEffects(reverb: Float, chorus: Float) { FluidSynthJni.configureEffects(reverb, chorus) }
  fun assignSoundFont(channel: Int, path: String, pitchBendRange: Int): Boolean {
    if (!FluidSynthJni.initialize(sampleRate)) return false
    val assigned = FluidSynthJni.assignSoundFont(channel, path)
    FluidSynthJni.setPitchBendSensitivity(channel, pitchBendRange.coerceIn(0, 24))
    return assigned
  }
  fun setPitchBendSensitivity(channel: Int, semitones: Int) {
    if (FluidSynthJni.initialize(sampleRate)) FluidSynthJni.setPitchBendSensitivity(channel, semitones.coerceIn(0, 24))
  }
  fun pitchBend(channel: Int, value: Int) { FluidSynthJni.pitchBend(channel, value.coerceIn(0, 16_383)) }
  fun setMasterVolume(percent: Int) { masterVolumePercent = percent.coerceIn(0, 100) }
  fun diagnostics(): Map<String, Any> = mapOf(
    "sampleRate" to sampleRate,
    "framesPerBurst" to renderFramesPerBurst,
    "renderFrames" to renderFramesPerBurst,
    "bufferFrames" to (track?.bufferSizeInFrames ?: 0),
    "bufferCapacityFrames" to (track?.bufferCapacityInFrames ?: 0),
    "bufferDurationMs" to ((track?.bufferSizeInFrames ?: 0) * 1_000.0 / sampleRate),
    "renderBlockDurationMs" to (renderFramesPerBurst * 1_000.0 / sampleRate),
    "underruns" to (track?.underrunCount ?: 0),
    "lowLatencyRequested" to (Build.VERSION.SDK_INT >= 26),
    "routedDevice" to (track?.routedDevice?.productName?.toString() ?: "não detectada")
  )
  fun loadSoundFont(path: String): Int = FluidSynthJni.loadSoundFont(path)

  fun stop() {
    val (output, thread) = synchronized(this) {
      running = false
      Pair(track, renderThread)
    }
    try { output?.pause(); output?.flush(); output?.stop() } catch (_: Throwable) {}
    thread?.interrupt()
    try { thread?.join(1_000) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
    if (output != null && thread?.isAlive != true) {
      synchronized(this) {
        if (track === output) {
          track = null
          if (renderThread === thread) renderThread = null
          try { output.release() } catch (_: Throwable) {}
        }
      }
    }
  }
}

/** MIDI byte-stream decoder; SysEx and system-common messages are skipped, never misread as notes. */
private class MidiStreamParser(private val onChannelMessage: (Int, Int, Int, Long) -> Unit) {
  private var currentStatus = 0
  private var runningStatus = 0
  private var expectedDataBytes = 0
  private var receivedDataBytes = 0
  private var firstDataByte = 0
  private var inSysEx = false

  @Synchronized
  fun accept(byteValue: Int, timestamp: Long) {
    val value = byteValue and 0xFF
    if (value >= 0xF8) return // realtime bytes may be interleaved with any message
    if (inSysEx) {
      if (value == 0xF7) inSysEx = false
      return
    }
    if (value >= 0x80) {
      if (value in 0x80..0xEF) {
        currentStatus = value
        runningStatus = value
        expectedDataBytes = if ((value and 0xF0) == 0xC0 || (value and 0xF0) == 0xD0) 1 else 2
      } else {
        runningStatus = 0
        currentStatus = value
        expectedDataBytes = when (value) {
          0xF0 -> { inSysEx = true; 0 }
          0xF1, 0xF3 -> 1
          0xF2 -> 2
          else -> 0
        }
        if (expectedDataBytes == 0) currentStatus = 0
      }
      receivedDataBytes = 0
      return
    }

    if (currentStatus == 0) {
      if (runningStatus == 0) return
      currentStatus = runningStatus
      expectedDataBytes = if ((runningStatus and 0xF0) == 0xC0 || (runningStatus and 0xF0) == 0xD0) 1 else 2
      receivedDataBytes = 0
    }
    if (receivedDataBytes == 0) firstDataByte = value and 0x7F
    receivedDataBytes += 1
    if (receivedDataBytes >= expectedDataBytes) {
      if (currentStatus in 0x80..0xEF) {
        val secondDataByte = if (expectedDataBytes == 2) value and 0x7F else 0
        onChannelMessage(currentStatus, firstDataByte, secondDataByte, timestamp)
      }
      currentStatus = runningStatus
      receivedDataBytes = 0
    }
  }
}

class TinPlayerNativeModule : Module() {
  private var previousInterruptionFilter: Int? = null
  private var previousNotificationPolicy: NotificationManager.Policy? = null
  private var dndAppliedByTinPlayer = false
  @Volatile private var pendingSharedFileUri: String? = null

  @Suppress("DEPRECATION")
  private fun sharedFileUri(intent: Intent?): String? {
    if (intent == null) return null
    val uri = intent.data
      ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
      ?: if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
      else intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri
    return uri?.takeIf { it.scheme == "content" || it.scheme == "file" }?.toString()
  }

  private fun soundFontDirectory(context: Context) = File(context.filesDir, "soundfonts").apply { mkdirs() }

  private fun soundFontEntry(file: File): Map<String, Any> {
    val displayName = file.name.substringAfter('_', file.name)
    val suffix = displayName.substringAfterLast('.', "").lowercase()
    return mapOf(
      "id" to file.name,
      "name" to displayName,
      "path" to file.absolutePath,
      "format" to if (suffix == "sf3") "SF3" else "SF2",
      "sizeBytes" to file.length()
    )
  }

  private fun sourceDisplayName(context: Context, source: Uri): String? {
    if (source.scheme != "content") return source.lastPathSegment
    val providerName = runCatching {
      context.contentResolver.query(source, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) cursor.getString(0) else null
      }
    }.getOrNull()?.takeIf { it.isNotBlank() }
    return providerName ?: Uri.decode(source.lastPathSegment ?: "").substringAfterLast('/').takeIf { it.isNotBlank() }
  }

  private fun importSoundFontFile(context: Context, uriValue: String, libraryTreeUri: String? = null): Map<String, Any> {
    val source = Uri.parse(uriValue)
    val displayName = sourceDisplayName(context, source)?.trim()?.trimEnd('.')?.takeIf { it.isNotBlank() } ?: "SoundFont"
    val nameSuffix = if (displayName.contains('.')) displayName.substringAfterLast('.').trim().lowercase() else ""
    val mimeSuffix = when (runCatching { context.contentResolver.getType(source)?.lowercase() }.getOrNull()) {
      "application/x-sf2", "audio/x-sf2", "audio/sf2", "application/x-soundfont", "audio/x-soundfont" -> "sf2"
      "application/x-sf3", "audio/x-sf3", "audio/sf3" -> "sf3"
      else -> null
    }
    val hasSoundFontExtension = nameSuffix == "sf2" || nameSuffix == "sf3"
    val sourceInput = when (source.scheme) {
      "content" -> context.contentResolver.openInputStream(source)
      "file" -> File(source.path ?: throw IllegalArgumentException("URI de arquivo inválida")).inputStream()
      else -> throw IllegalArgumentException("Apenas URI content:// ou file:// é aceita")
    } ?: throw IllegalArgumentException("Não foi possível ler o arquivo selecionado")
    val input = BufferedInputStream(sourceInput)
    input.mark(12)
    val header = ByteArray(12)
    var headerSize = 0
    while (headerSize < header.size) {
      val count = input.read(header, headerSize, header.size - headerSize)
      if (count <= 0) break
      headerSize += count
    }
    input.reset()
    val hasRiffSoundFontHeader = headerSize == 12 &&
      String(header, 0, 4, Charsets.US_ASCII) == "RIFF" &&
      String(header, 8, 4, Charsets.US_ASCII) == "sfbk"
    val suffix = when {
      hasRiffSoundFontHeader && hasSoundFontExtension -> nameSuffix
      hasRiffSoundFontHeader && mimeSuffix != null -> mimeSuffix
      hasRiffSoundFontHeader -> "sf2"
      else -> null
    }
    if (suffix == null) {
      input.close()
      throw IllegalArgumentException("Arquivo não reconhecido como SoundFont: esperado SF2/SF3 (assinatura RIFF/sfbk), recebido '$displayName'")
    }
    val directory = soundFontDirectory(context)
    val safeBaseName = displayName.replace(Regex("[^A-Za-z0-9._ -]"), "_").trim().take(150).ifBlank { "SoundFont" }
    val safeName = if (hasSoundFontExtension) safeBaseName else "$safeBaseName.$suffix"
    val destination = File(directory, "${UUID.randomUUID()}_$safeName")
    try {
      input.use { inputStream -> destination.outputStream().use { output -> inputStream.copyTo(output) } }
    } catch (error: Throwable) {
      destination.delete()
      throw error
    }
    val entry = soundFontEntry(destination).toMutableMap()
    if (!libraryTreeUri.isNullOrBlank()) {
      val persistentUri = runCatching {
        val tree = Uri.parse(libraryTreeUri)
        val rootDocument = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
        val stored = DocumentsContract.createDocument(
          context.contentResolver,
          rootDocument,
          if (suffix == "sf3") "audio/x-sf3" else "audio/x-sf2",
          "${UUID.randomUUID().toString().take(8)}_$safeName"
        ) ?: throw IllegalStateException("O provedor não criou o arquivo SoundFont")
        context.contentResolver.openOutputStream(stored, "w")?.use { output ->
          destination.inputStream().use { sourceStream -> sourceStream.copyTo(output) }
        } ?: throw IllegalStateException("Não foi possível gravar no diretório selecionado")
        stored.toString()
      }.getOrNull()
      if (persistentUri != null) entry["persistentUri"] = persistentUri
    }
    return entry
  }

  private data class TrackMidiConfig(val enabled: Boolean = true, val channel: Int = 1, val octave: Int = 0, val low: Int = 0, val high: Int = 127, val bendRange: Int = 2, val deviceId: Int? = null)
  private data class RoutedMidiNote(val trackIndex: Int, val note: Int)

  @Volatile private var engine: FluidSynthEngine? = null
  private val engineLock = Any()
  @Volatile private var outputSampleRate = 48_000
  @Volatile private var outputFramesPerBurst = 192
  @Volatile private var requestedBufferFrames = 0
  private val bufferOptions = setOf(0, 64, 96, 128, 192, 256, 384, 512, 768, 1_024)
  private fun refreshAudioProperties(context: Context) {
    val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    outputSampleRate = audioManager?.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE)?.toIntOrNull()?.takeIf { it in 8_000..192_000 } ?: 48_000
    outputFramesPerBurst = audioManager?.getProperty(AudioManager.PROPERTY_OUTPUT_FRAMES_PER_BUFFER)?.toIntOrNull()?.coerceIn(64, 2_048) ?: 192
  }
  private fun effectiveRenderFrames() = outputFramesPerBurst.coerceIn(64, 512)
  private fun effectiveTargetBufferFrames() = if (requestedBufferFrames == 0) {
    maxOf(outputFramesPerBurst * 2, 192).coerceAtMost(2_048)
  } else {
    maxOf(requestedBufferFrames, outputFramesPerBurst).coerceAtMost(2_048)
  }
  private fun getOrCreateEngine(): FluidSynthEngine = synchronized(engineLock) {
    engine ?: FluidSynthEngine(outputSampleRate, effectiveRenderFrames(), effectiveTargetBufferFrames()).also { engine = it }
  }
  @Volatile private var trackMidiConfigs = Array(MAX_TRACKS) { index -> TrackMidiConfig(channel = index + 1) }
  private val activeMidiNotes = ConcurrentHashMap<String, RoutedMidiNote>()
  @Volatile private var masterVolumeMidiCc = 7
  private var midiManager: MidiManager? = null
  private val openDevices = ConcurrentHashMap<Int, MidiDevice>()
  private val openPorts = ConcurrentHashMap<Int, android.media.midi.MidiOutputPort>()
  private val connectionTokens = ConcurrentHashMap<Int, Int>()
  private val attemptSequence = java.util.concurrent.atomic.AtomicInteger()
  private fun midiDeviceKey(info: MidiDeviceInfo): String {
    val properties = info.properties
    val name = properties.getString(MidiDeviceInfo.PROPERTY_NAME) ?: "MIDI ${info.id}"
    val manufacturer = properties.getString(MidiDeviceInfo.PROPERTY_MANUFACTURER).orEmpty()
    val product = properties.getString(MidiDeviceInfo.PROPERTY_PRODUCT).orEmpty()
    val serial = if (Build.VERSION.SDK_INT >= 23) properties.getString("serial_number") else null
    return if (!serial.isNullOrBlank()) "serial:${serial.trim()}" else "device:${manufacturer.trim()}|${product.trim()}|${name.trim()}|${info.id}"
  }
  private fun startRoutedNote(sourceKey: String, trackIndex: Int, note: Int, velocity: Int) {
    synchronized(activeMidiNotes) {
      val routed = RoutedMidiNote(trackIndex, note)
      val previous = activeMidiNotes.remove(sourceKey)
      if (previous != null && activeMidiNotes.values.none { it == previous }) engine?.noteOff(previous.trackIndex, previous.note)
      val alreadyPlaying = activeMidiNotes.containsValue(routed)
      activeMidiNotes[sourceKey] = routed
      if (!alreadyPlaying) engine?.noteOn(trackIndex, note, velocity)
    }
  }
  private fun stopRoutedNote(sourceKey: String) {
    synchronized(activeMidiNotes) {
      val routed = activeMidiNotes.remove(sourceKey) ?: return
      if (activeMidiNotes.values.none { it == routed }) engine?.noteOff(routed.trackIndex, routed.note)
    }
  }
  private fun stopNotesForDevice(deviceId: Int) {
    synchronized(activeMidiNotes) {
      val prefix = "$deviceId:"
      val removed = activeMidiNotes.entries.filter { it.key.startsWith(prefix) }.mapNotNull { entry ->
        if (activeMidiNotes.remove(entry.key, entry.value)) entry.value else null
      }.distinct()
      removed.filter { routed -> activeMidiNotes.values.none { it == routed } }.forEach { engine?.noteOff(it.trackIndex, it.note) }
    }
  }
  private val deviceListener = object : MidiManager.DeviceCallback() {
    override fun onDeviceAdded(device: MidiDeviceInfo) { sendEvent("onMidiDevicesChanged") }
    override fun onDeviceRemoved(device: MidiDeviceInfo) {
      connectionTokens[device.id] = attemptSequence.incrementAndGet()
      openPorts.remove(device.id)?.close()
      openDevices.remove(device.id)?.close()
      stopNotesForDevice(device.id)
      sendEvent("onMidiDevicesChanged")
    }
  }

  override fun definition() = ModuleDefinition {
    Name("TinPlayerNative")
    Events("onMidiMessage", "onMidiDevicesChanged", "onSharedFileReceived")

    Function("hasNotificationPolicyAccess") {
      val context = appContext.reactContext ?: return@Function false
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.isNotificationPolicyAccessGranted
    }

    AsyncFunction("openNotificationPolicySettings") {
      val activity = appContext.currentActivity
        ?: throw IllegalStateException("Não foi possível abrir as configurações do Android")
      activity.startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS))
      true
    }

    Function("setDoNotDisturbEnabled") { enabled: Boolean ->
      val context = appContext.reactContext ?: return@Function false
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (!manager.isNotificationPolicyAccessGranted) return@Function false
      if (enabled) {
        if (!dndAppliedByTinPlayer) {
          previousInterruptionFilter = manager.currentInterruptionFilter
          previousNotificationPolicy = manager.notificationPolicy
        }
        // Allow media while no calls, messages, alarms, or other notifications can interrupt.
        manager.setNotificationPolicy(NotificationManager.Policy(
          NotificationManager.Policy.PRIORITY_CATEGORY_MEDIA,
          0,
          0
        ))
        manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
        dndAppliedByTinPlayer = true
      } else if (dndAppliedByTinPlayer) {
        previousNotificationPolicy?.let { manager.setNotificationPolicy(it) }
        manager.setInterruptionFilter(previousInterruptionFilter ?: NotificationManager.INTERRUPTION_FILTER_ALL)
        previousInterruptionFilter = null
        previousNotificationPolicy = null
        dndAppliedByTinPlayer = false
      }
      true
    }

    OnCreate {
      val context = appContext.reactContext ?: return@OnCreate
      pendingSharedFileUri = sharedFileUri(appContext.currentActivity?.intent)
      refreshAudioProperties(context)
      requestedBufferFrames = context.getSharedPreferences("tinplayer-audio", Context.MODE_PRIVATE).getInt("buffer_frames", 0).let { if (it in bufferOptions) it else 0 }
      midiManager = context.getSystemService(Context.MIDI_SERVICE) as? MidiManager
      midiManager?.registerDeviceCallback(deviceListener, null)
    }

    OnNewIntent { intent ->
      val uri = sharedFileUri(intent)
      if (uri != null) {
        pendingSharedFileUri = uri
        sendEvent("onSharedFileReceived", mapOf("uri" to uri))
      }
    }

    OnDestroy {
      val context = appContext.reactContext
      if (dndAppliedByTinPlayer && context != null) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.isNotificationPolicyAccessGranted) {
          previousNotificationPolicy?.let { manager.setNotificationPolicy(it) }
          manager.setInterruptionFilter(previousInterruptionFilter ?: NotificationManager.INTERRUPTION_FILTER_ALL)
        }
        dndAppliedByTinPlayer = false
        previousInterruptionFilter = null
        previousNotificationPolicy = null
      }
      midiManager?.unregisterDeviceCallback(deviceListener)
      openPorts.values.forEach { it.close() }
      openDevices.values.forEach { it.close() }
      openPorts.clear(); openDevices.clear()
      synchronized(engineLock) { engine?.stop(); FluidSynthJni.shutdown(); engine = null }
    }

    AsyncFunction("startAudio") {
      appContext.reactContext?.let { context -> synchronized(engineLock) {
        if (engine?.isRunning() != true) {
          engine?.stop()
          engine = null
          refreshAudioProperties(context)
        }
      } }
      val current = getOrCreateEngine()
      val started = current.start()
      if (started) trackMidiConfigs.forEachIndexed { index, config -> current.setPitchBendSensitivity(index, config.bendRange) }
      started
    }

    AsyncFunction("getAudioDiagnostics") {
      getOrCreateEngine().diagnostics() + mapOf("requestedBufferFrames" to requestedBufferFrames, "deviceFramesPerBurst" to outputFramesPerBurst)
    }

    Function("getAudioBufferPreference") { requestedBufferFrames }

    Function("configureAudioBuffer") { requested: Int ->
      require(requested in bufferOptions) { "Buffer não suportado" }
      val context = appContext.reactContext ?: return@Function false
      synchronized(engineLock) {
        engine?.stop()
        engine = null
        refreshAudioProperties(context)
        requestedBufferFrames = requested
        context.getSharedPreferences("tinplayer-audio", Context.MODE_PRIVATE).edit().putInt("buffer_frames", requested).apply()
      }
      true
    }

    AsyncFunction("importSoundFont") { uriValue: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Contexto Android indisponível")
      importSoundFontFile(context, uriValue)
    }

    AsyncFunction("importSoundFontToDirectory") { uriValue: String, directoryUri: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Contexto Android indisponível")
      importSoundFontFile(context, uriValue, directoryUri)
    }

    AsyncFunction("getDocumentDisplayName") { uriValue: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Contexto Android indisponível")
      sourceDisplayName(context, Uri.parse(uriValue)) ?: ""
    }

    Function("getInitialSharedFileUri") {
      pendingSharedFileUri.also { pendingSharedFileUri = null }
    }

    AsyncFunction("listSoundFonts") {
      val context = appContext.reactContext ?: throw IllegalStateException("Contexto Android indisponível")
      soundFontDirectory(context).listFiles()
        ?.filter { it.isFile && it.extension.lowercase() in listOf("sf2", "sf3") }
        ?.sortedBy { it.name.lowercase() }
        ?.map { soundFontEntry(it) }
        ?: emptyList<Map<String, Any>>()
    }

    AsyncFunction("assignSoundFont") { trackIndex: Int, path: String ->
      require(trackIndex in 0 until MAX_TRACKS) { "Pista SoundFont inválida" }
      val context = appContext.reactContext ?: throw IllegalStateException("Contexto Android indisponível")
      val localPath = if (path.startsWith("content://") || path.startsWith("file://")) {
        importSoundFontFile(context, path)["path"] as? String
          ?: throw IllegalArgumentException("Não foi possível copiar o SoundFont escolhido")
      } else {
        val directory = soundFontDirectory(context).canonicalFile
        val file = File(path).canonicalFile
        require(file.parentFile == directory && file.isFile && file.extension.lowercase() in listOf("sf2", "sf3")) {
          "Selecione um arquivo da biblioteca SoundFont do TinPlayer"
        }
        file.absolutePath
      }
      getOrCreateEngine().assignSoundFont(trackIndex, localPath, trackMidiConfigs[trackIndex].bendRange)
    }

    Function("setTrackMidiRouting") { channels: List<Int> ->
      require(channels.size <= MAX_TRACKS && channels.all { it in 0..16 }) { "Roteamento aceita até $MAX_TRACKS pistas; 0 desativa a pista" }
      val next = trackMidiConfigs.copyOf()
      next.indices.forEach { index ->
        val channel = channels.getOrNull(index) ?: 0
        next[index] = next[index].copy(enabled = channel > 0, channel = channel.takeIf { it > 0 } ?: next[index].channel)
      }
      trackMidiConfigs = next
    }

    Function("configureTrackMidi") { trackIndex: Int, enabled: Boolean, channel: Int, octaveShift: Int, lowNote: Int, highNote: Int, pitchBendRange: Int, deviceId: Int ->
      require(trackIndex in 0 until MAX_TRACKS && channel in 1..16 && octaveShift in -4..4 && lowNote in 0..126 && highNote in (lowNote + 1)..127 && pitchBendRange in 0..24) {
        "Configuração MIDI da pista fora do intervalo permitido"
      }
      val next = trackMidiConfigs.copyOf()
      val sourceId = when { deviceId == -1 -> null; deviceId >= 0 -> deviceId; else -> -2 }
      next[trackIndex] = TrackMidiConfig(enabled, channel, octaveShift, lowNote, highNote, pitchBendRange, sourceId)
      trackMidiConfigs = next
      engine?.setPitchBendSensitivity(trackIndex, pitchBendRange)
    }

    Function("configureEffects") { reverb: Double, chorus: Double ->
      require(reverb in 0.0..1.0 && chorus in 0.0..1.0) { "Níveis de efeito devem estar entre 0 e 1" }
      getOrCreateEngine().configureEffects(reverb.toFloat(), chorus.toFloat())
    }

    Function("setMasterVolume") { percent: Int ->
      require(percent in 0..100) { "Volume master deve estar entre 0 e 100" }
      getOrCreateEngine().setMasterVolume(percent)
    }

    Function("setMasterVolumeMidiCc") { cc: Int ->
      require(cc == -1 || cc in 0..127) { "CC do volume master deve estar entre 0 e 127 ou -1 para desativar" }
      masterVolumeMidiCc = cc
    }

    Function("playTestTone") { note: Int, durationMs: Int ->
      val current = getOrCreateEngine()
      if (current.start()) {
        val safeNote = note.coerceIn(0, 127)
        current.noteOn(0, safeNote, 88)
        Handler(Looper.getMainLooper()).postDelayed({ current.noteOff(0, safeNote) }, durationMs.coerceIn(80, 3_000).toLong())
      }
    }

    Function("stopAudio") { synchronized(engineLock) { engine?.stop() } }

    AsyncFunction("scanMidiDevices") {
      val manager = midiManager ?: return@AsyncFunction emptyList<Map<String, Any>>()
      manager.devices.map { info ->
        val properties = info.properties
        mapOf(
          "id" to info.id,
          "key" to midiDeviceKey(info),
          "name" to (properties.getString(MidiDeviceInfo.PROPERTY_NAME) ?: "MIDI ${info.id}"),
          "manufacturer" to (properties.getString(MidiDeviceInfo.PROPERTY_MANUFACTURER) ?: ""),
          "product" to (properties.getString(MidiDeviceInfo.PROPERTY_PRODUCT) ?: ""),
          "inputPorts" to info.inputPortCount,
          "outputPorts" to info.outputPortCount
        )
      }
    }

    AsyncFunction("connectMidiOutputPort") { deviceId: Int, portNumber: Int, promise: Promise ->
      val manager = midiManager
      val info = manager?.devices?.firstOrNull { it.id == deviceId }
      if (manager == null || info == null || portNumber !in 0 until info.outputPortCount) {
        promise.resolve(false)
        return@AsyncFunction
      }
      val token = attemptSequence.incrementAndGet()
      connectionTokens[deviceId] = token
      openPorts.remove(deviceId)?.close()
      openDevices.remove(deviceId)?.close()
      try {
        manager.openDevice(info, { device ->
          if (connectionTokens[deviceId] != token) {
            device?.close()
            promise.resolve(false)
            return@openDevice
          }
          if (device == null) {
            connectionTokens.remove(deviceId, token)
            promise.resolve(false)
            return@openDevice
          }
          val port = try { device.openOutputPort(portNumber) } catch (_: Throwable) { null }
          if (port == null) {
            device.close()
            connectionTokens.remove(deviceId, token)
            promise.resolve(false)
            return@openDevice
          }
          val sourceDeviceKey = midiDeviceKey(info)
          val parser = MidiStreamParser { status, data1, data2, timestamp ->
            val command = status and 0xF0
            val channel = status and 0x0F
            if (command == 0xB0 && data1 == masterVolumeMidiCc) {
              engine?.setMasterVolume((data2 * 100 + 63) / 127)
            }
            trackMidiConfigs.forEachIndexed { trackIndex, config ->
              val key = "$deviceId:$trackIndex:$channel:$data1"
              val sourceMatches = config.deviceId == null || config.deviceId == deviceId
              if (command == 0x80 || (command == 0x90 && data2 == 0)) {
                stopRoutedNote(key)
              } else if (config.enabled && config.channel == channel + 1 && sourceMatches) {
                when (command) {
                  0x90 -> if (data1 in config.low..config.high) {
                    val shifted = (data1 + config.octave * 12).coerceIn(0, 127)
                    startRoutedNote(key, trackIndex, shifted, data2)
                  }
                  0xB0 -> engine?.controlChange(trackIndex, data1, data2)
                  0xC0 -> engine?.programChange(trackIndex, data1)
                  0xE0 -> engine?.pitchBend(trackIndex, data1 or (data2 shl 7))
                }
              }
            }
            sendEvent("onMidiMessage", mapOf(
              "status" to status, "command" to command, "channel" to channel,
              "data1" to data1, "data2" to data2, "timestamp" to timestamp,
              "dispatchDelayMs" to if (timestamp > 0) ((System.nanoTime() - timestamp).coerceAtLeast(0L) / 1_000_000.0) else -1.0,
              "deviceId" to deviceId, "deviceKey" to sourceDeviceKey
            ))
          }
          val receiver = object : MidiReceiver() {
            override fun onSend(msg: ByteArray, offset: Int, count: Int, timestamp: Long) {
              for (i in offset until offset + count) parser.accept(msg[i].toInt(), timestamp)
            }
          }
          try {
            port.connect(receiver)
            if (connectionTokens[deviceId] != token) {
              port.close(); device.close(); promise.resolve(false)
            } else {
              openDevices[deviceId] = device
              openPorts[deviceId] = port
              promise.resolve(true)
            }
          } catch (_: Throwable) {
            port.close(); device.close()
            connectionTokens.remove(deviceId, token)
            promise.resolve(false)
          }
        }, Handler(Looper.getMainLooper()))
      } catch (_: Throwable) {
        connectionTokens.remove(deviceId, token)
        promise.resolve(false)
      }
    }

    Function("disconnectMidi") { deviceId: Int ->
      connectionTokens[deviceId] = attemptSequence.incrementAndGet()
      openPorts.remove(deviceId)?.close()
      openDevices.remove(deviceId)?.close()
      stopNotesForDevice(deviceId)
    }
  }
}
