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
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.PI
import kotlin.math.sin

private data class Voice(var phase: Double, val frequency: Double, val amplitude: Double)

/**
 * Functional native spike for Android routing tests. Uses AudioTrack streaming as a baseline;
 * this is not the planned Oboe/FluidSynth production engine and makes no latency guarantee.
 */
private class ToneEngine {
  private val sampleRate = 48_000
  private val voices = ConcurrentHashMap<Int, Voice>()
  @Volatile private var running = false
  private var track: AudioTrack? = null
  private var renderThread: Thread? = null

  @Synchronized
  fun start(): Boolean {
    if (running) return true
    if (renderThread?.isAlive == true) return false
    val minBytes = AudioTrack.getMinBufferSize(
      sampleRate,
      AudioFormat.CHANNEL_OUT_MONO,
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
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
          .build()
      )
      .setBufferSizeInBytes(maxOf(minBytes * 2, sampleRate / 5))
      .setTransferMode(AudioTrack.MODE_STREAM)
    if (Build.VERSION.SDK_INT >= 26) builder.setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
    val created = try { builder.build() } catch (_: Throwable) { return false }
    if (created.state != AudioTrack.STATE_INITIALIZED) {
      created.release()
      return false
    }
    return try {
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
    val buffer = ShortArray(256)
    try {
      Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
      while (running) {
        val activeVoices = voices.values.toList()
        for (i in buffer.indices) {
          var sample = 0.0
          activeVoices.forEach { voice ->
            sample += sin(voice.phase) * voice.amplitude
            voice.phase += 2.0 * PI * voice.frequency / sampleRate
            if (voice.phase >= 2.0 * PI) voice.phase -= 2.0 * PI
          }
          buffer[i] = (sample.coerceIn(-0.95, 0.95) * Short.MAX_VALUE).toInt().toShort()
        }
        var writtenTotal = 0
        while (running && writtenTotal < buffer.size) {
          val written = output.write(buffer, writtenTotal, buffer.size - writtenTotal, AudioTrack.WRITE_BLOCKING)
          if (written <= 0) break
          writtenTotal += written
        }
        if (writtenTotal < buffer.size) break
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

  fun noteOn(channel: Int, note: Int, velocity: Int) {
    if (velocity <= 0) {
      noteOff(channel, note)
      return
    }
    val key = channel * 128 + note
    val frequency = 440.0 * 2.0.pow((note - 69) / 12.0)
    voices[key] = Voice(0.0, frequency, (velocity / 127.0) * 0.08)
  }

  fun noteOff(channel: Int, note: Int) { voices.remove(channel * 128 + note) }
  fun allNotesOff() { voices.clear() }

  fun stop() {
    val (output, thread) = synchronized(this) {
      running = false
      Pair(track, renderThread)
    }
    voices.clear()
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

private fun Double.pow(power: Double): Double = Math.pow(this, power)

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
  @Volatile private var engine: ToneEngine? = null
  private val engineLock = Any()
  private fun getOrCreateEngine(): ToneEngine = synchronized(engineLock) {
    engine ?: ToneEngine().also { engine = it }
  }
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
      synchronized(engineLock) { engine?.stop(); engine = null }
    }

    AsyncFunction("startAudio") {
      getOrCreateEngine().start()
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
            if (command == 0x90 && data2 > 0) engine?.noteOn(channel, data1, data2)
            if (command == 0x80 || (command == 0x90 && data2 == 0)) engine?.noteOff(channel, data1)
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
