package expo.modules.tinplayernative

import java.nio.ByteBuffer

internal object FluidSynthJni {
  init { System.loadLibrary("tinplayer_fluidsynth") }
  external fun initialize(sampleRate: Int): Boolean
  external fun loadSoundFont(path: String): Int
  external fun assignSoundFont(channel: Int, path: String): Boolean
  external fun unloadSoundFont(id: Int): Boolean
  external fun render(target: ByteBuffer, frames: Int): Boolean
  external fun noteOn(channel: Int, note: Int, velocity: Int)
  external fun noteOff(channel: Int, note: Int)
  external fun controlChange(channel: Int, control: Int, value: Int)
  external fun programChange(channel: Int, program: Int)
  external fun pitchBend(channel: Int, value: Int)
  external fun setPitchBendSensitivity(channel: Int, semitones: Int)
  external fun configureEffects(reverb: Float, chorus: Float)
  external fun shutdown()
}
