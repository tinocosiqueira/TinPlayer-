package expo.modules.tinplayernative

import android.content.Context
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
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import java.util.concurrent.ConcurrentHashMap
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.io.File
import java.util.UUID

/** FluidSynth PCM blocks are rendered off the UI thread and streamed through Android AudioTrack. */
private class FluidSynthEngine {
  private val sampleRate = 48_000
  @Volatile private var running = false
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
      .setBufferSizeInBytes(maxOf(minBytes * 2, sampleRate / 10))
      .setTransferMode(AudioTrack.MODE_STREAM)
    if (Build.VERSION.SDK_INT >= 26) builder.setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
    val created = try { builder.build() } catch (_: Throwable) { return false }
    if (created.state != AudioTrack.STATE_INITIALIZED) {
      created.release()
      return false
    }
    return try {
      if (!FluidSynthJni.initialize()) { created.release(); return false }
      track = created
      running = true
      created.play()
      renderThread = Thread({ renderLoop(created) }, "TinPlayer-Audio").apply {
        priority = Thread.MAX_PRIORITY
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
    val buffer = ByteBuffer.allocateDirect(256 * 2 * 2).order(ByteOrder.nativeOrder())
    try {
      Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
      while (running) {
        buffer.clear()
        if (!FluidSynthJni.render(buffer, 256)) break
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
  fun noteOff(channel: Int, note: Int) { FluidSynthJni.noteOff(channel, note) }
  fun controlChange(channel: Int, control: Int, value: Int) { FluidSynthJni.controlChange(channel, control, value) }
  fun programChange(channel: Int, program: Int) { FluidSynthJni.programChange(channel, program) }
  fun configureEffects(reverb: Float, chorus: Float) { FluidSynthJni.configureEffects(reverb, chorus) }
  fun allNotesOff() { for (channel in 0 until 16) FluidSynthJni.controlChange(channel, 123, 0) }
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
  @Volatile private var engine: FluidSynthEngine? = null
  private val engineLock = Any()
  private fun getOrCreateEngine(): FluidSynthEngine = synchronized(engineLock) {
    engine ?: FluidSynthEngine().also { engine = it }
  }
  @Volatile private var trackMidiChannels = IntArray(10) { it + 1 }
  private var midiManager: MidiManager? = null
  private val openDevices = ConcurrentHashMap<Int, MidiDevice>()
  private val openPorts = ConcurrentHashMap<Int, android.media.midi.MidiOutputPort>()
  private val connectionTokens = ConcurrentHashMap<Int, Int>()
  private val attemptSequence = java.util.concurrent.atomic.AtomicInteger()
  private val deviceListener = object : MidiManager.DeviceCallback() {
    override fun onDeviceAdded(device: MidiDeviceInfo) { sendEvent("onMidiDevicesChanged") }
    override fun onDeviceRemoved(device: MidiDeviceInfo) {
      connectionTokens[device.id] = attemptSequence.incrementAndGet()
      openPorts.remove(device.id)?.close()
      openDevices.remove(device.id)?.close()
      engine?.allNotesOff()
      sendEvent("onMidiDevicesChanged")
    }
  }

  override fun definition() = ModuleDefinition {
    Name("TinPlayerNative")
    Events("onMidiMessage", "onMidiDevicesChanged")

    OnCreate {
      val context = appContext.reactContext ?: return@OnCreate
      midiManager = context.getSystemService(Context.MIDI_SERVICE) as? MidiManager
      midiManager?.registerDeviceCallback(deviceListener, null)
    }

    OnDestroy {
      midiManager?.unregisterDeviceCallback(deviceListener)
      openPorts.values.forEach { it.close() }
      openDevices.values.forEach { it.close() }
      openPorts.clear(); openDevices.clear()
      synchronized(engineLock) { engine?.stop(); FluidSynthJni.shutdown(); engine = null }
    }

    AsyncFunction("startAudio") {
      getOrCreateEngine().start()
    }

    AsyncFunction("loadSoundFont") { uriValue: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Contexto Android indisponível")
      val source = Uri.parse(uriValue)
      val suffix = (source.lastPathSegment ?: "").substringAfterLast('.', "").lowercase()
      require(suffix == "sf2" || suffix == "sf3") { "Formato não suportado: selecione um arquivo SF2 ou SF3" }
      val directory = File(context.filesDir, "soundfonts").apply { mkdirs() }
      val destination = File(directory, "${UUID.randomUUID()}.$suffix")
      val input = when (source.scheme) {
        "content" -> context.contentResolver.openInputStream(source)
        "file" -> File(source.path ?: throw IllegalArgumentException("URI de arquivo inválida")).inputStream()
        else -> throw IllegalArgumentException("Apenas URI content:// ou file:// é aceita")
      } ?: throw IllegalArgumentException("Não foi possível ler o arquivo selecionado")
      input.use { inputStream -> destination.outputStream().use { output -> inputStream.copyTo(output) } }
      val id = getOrCreateEngine().loadSoundFont(destination.absolutePath)
      if (id < 0) { destination.delete(); throw IllegalArgumentException("FluidSynth rejeitou o arquivo SoundFont") }
      mapOf("id" to id, "path" to destination.absolutePath)
    }

    Function("setTrackMidiRouting") { channels: List<Int> ->
      require(channels.size <= 10 && channels.all { it in 0..16 }) { "Roteamento aceita até 10 canais; 0 desativa a pista" }
      trackMidiChannels = IntArray(10) { index -> channels.getOrNull(index) ?: 0 }
    }

    Function("configureEffects") { reverb: Double, chorus: Double ->
      require(reverb in 0.0..1.0 && chorus in 0.0..1.0) { "Níveis de efeito devem estar entre 0 e 1" }
      getOrCreateEngine().configureEffects(reverb.toFloat(), chorus.toFloat())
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
          val parser = MidiStreamParser { status, data1, data2, timestamp ->
            val command = status and 0xF0
            val channel = status and 0x0F
            trackMidiChannels.forEachIndexed { trackIndex, inputChannel ->
              if (inputChannel == channel + 1) {
                if (command == 0x90 && data2 > 0) engine?.noteOn(trackIndex, data1, data2)
                if (command == 0x80 || (command == 0x90 && data2 == 0)) engine?.noteOff(trackIndex, data1)
                if (command == 0xB0) engine?.controlChange(trackIndex, data1, data2)
                if (command == 0xC0) engine?.programChange(trackIndex, data1)
              }
            }
            sendEvent("onMidiMessage", mapOf(
              "status" to status, "command" to command, "channel" to channel,
              "data1" to data1, "data2" to data2, "timestamp" to timestamp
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
      engine?.allNotesOff()
    }
  }
}
