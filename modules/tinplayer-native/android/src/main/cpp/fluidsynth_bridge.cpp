#include <jni.h>
#include <fluidsynth.h>
#include <mutex>
#include <string>

#include <unordered_map>
namespace {
std::mutex synth_mutex;
fluid_settings_t* settings = nullptr;
fluid_synth_t* synth = nullptr;

int configured_sample_rate = 48000;
std::unordered_map<std::string, int> soundfont_ids;

bool ensure_synth(int sample_rate = configured_sample_rate) {
  if (synth) return true;
  configured_sample_rate = sample_rate > 0 ? sample_rate : 48000;
  settings = new_fluid_settings();
  if (!settings) return false;
  fluid_settings_setnum(settings, "synth.sample-rate", static_cast<double>(configured_sample_rate));
  fluid_settings_setint(settings, "synth.polyphony", 256);
  fluid_settings_setint(settings, "synth.reverb.active", 1);
  fluid_settings_setint(settings, "synth.chorus.active", 1);
  synth = new_fluid_synth(settings);
  if (!synth) {
    delete_fluid_settings(settings);
    settings = nullptr;
    return false;
  }
  return true;
}

int load_soundfont_locked(const std::string& file_path) {
  if (!ensure_synth()) return -1;
  const auto found = soundfont_ids.find(file_path);
  if (found != soundfont_ids.end()) return found->second;
  const int id = fluid_synth_sfload(synth, file_path.c_str(), 0);
  if (id >= 0) soundfont_ids.emplace(file_path, id);
  return id;
}

void throw_state(JNIEnv* env, const char* message) {
  jclass type = env->FindClass("java/lang/IllegalStateException");
  if (type) env->ThrowNew(type, message);
}
}

extern "C" JNIEXPORT jboolean JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_initialize(JNIEnv*, jclass, jint sample_rate) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  return ensure_synth(sample_rate) ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jint JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_loadSoundFont(JNIEnv* env, jclass, jstring path) {
  if (!path) return -1;
  const char* chars = env->GetStringUTFChars(path, nullptr);
  if (!chars) return -1;
  std::string file_path(chars);
  env->ReleaseStringUTFChars(path, chars);
  std::lock_guard<std::mutex> lock(synth_mutex);
  return load_soundfont_locked(file_path);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_assignSoundFont(JNIEnv* env, jclass, jint channel, jstring path) {
  if (!path || channel < 0 || channel >= 16) return JNI_FALSE;
  const char* chars = env->GetStringUTFChars(path, nullptr);
  if (!chars) return JNI_FALSE;
  std::string file_path(chars);
  env->ReleaseStringUTFChars(path, chars);
  std::lock_guard<std::mutex> lock(synth_mutex);
  const int id = load_soundfont_locked(file_path);
  return id >= 0 && fluid_synth_program_select(synth, channel, id, 0, 0) == FLUID_OK ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_unloadSoundFont(JNIEnv*, jclass, jint soundfont_id) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  return synth && fluid_synth_sfunload(synth, soundfont_id, 0) == FLUID_OK ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_render(JNIEnv* env, jclass, jobject target, jint frames) {
  if (frames <= 0 || frames > 2048 || !target) return JNI_FALSE;
  auto* output = static_cast<int16_t*>(env->GetDirectBufferAddress(target));
  const jlong capacity = env->GetDirectBufferCapacity(target);
  if (!output || capacity < static_cast<jlong>(frames) * 4) return JNI_FALSE;
  std::lock_guard<std::mutex> lock(synth_mutex);
  if (!ensure_synth()) return JNI_FALSE;
  // Interleaved PCM16 stereo scratch arrays. The block is bounded to 2048 frames.
  static thread_local float left[2048];
  static thread_local float right[2048];
  if (fluid_synth_write_float(synth, frames, left, 0, 1, right, 0, 1) != FLUID_OK) return JNI_FALSE;
  for (int i = 0; i < frames; ++i) {
    const float l = left[i] < -1.f ? -1.f : (left[i] > 1.f ? 1.f : left[i]);
    const float r = right[i] < -1.f ? -1.f : (right[i] > 1.f ? 1.f : right[i]);
    output[2 * i] = static_cast<int16_t>(l * 32767.f);
    output[2 * i + 1] = static_cast<int16_t>(r * 32767.f);
  }
  return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_noteOn(JNIEnv*, jclass, jint channel, jint note, jint velocity) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  if (ensure_synth() && channel >= 0 && channel < 16 && note >= 0 && note < 128 && velocity >= 0 && velocity < 128)
    fluid_synth_noteon(synth, channel, note, velocity);
}
extern "C" JNIEXPORT void JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_noteOff(JNIEnv*, jclass, jint channel, jint note) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  if (synth && channel >= 0 && channel < 16 && note >= 0 && note < 128) fluid_synth_noteoff(synth, channel, note);
}
extern "C" JNIEXPORT void JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_controlChange(JNIEnv*, jclass, jint channel, jint control, jint value) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  if (synth && channel >= 0 && channel < 16 && control >= 0 && control < 128 && value >= 0 && value < 128)
    fluid_synth_cc(synth, channel, control, value);
}
extern "C" JNIEXPORT void JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_programChange(JNIEnv*, jclass, jint channel, jint program) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  if (synth && channel >= 0 && channel < 16 && program >= 0 && program < 128)
    fluid_synth_program_change(synth, channel, program);
}

extern "C" JNIEXPORT void JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_pitchBend(JNIEnv*, jclass, jint channel, jint value) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  if (synth && channel >= 0 && channel < 16 && value >= 0 && value <= 16383)
    fluid_synth_pitch_bend(synth, channel, value);
}

extern "C" JNIEXPORT void JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_setPitchBendSensitivity(JNIEnv*, jclass, jint channel, jint semitones) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  if (ensure_synth() && channel >= 0 && channel < 16 && semitones >= 0 && semitones <= 24)
    fluid_synth_pitch_wheel_sens(synth, channel, semitones);
}
extern "C" JNIEXPORT void JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_configureEffects(JNIEnv*, jclass, jfloat reverb, jfloat chorus) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  if (!ensure_synth()) return;
  const double wet = reverb < 0.f ? 0.0 : (reverb > 1.f ? 1.0 : reverb);
  const double chorus_wet = chorus < 0.f ? 0.0 : (chorus > 1.f ? 1.0 : chorus);
  fluid_synth_set_reverb(synth, 0.61, 0.25, 80.0, wet);
  fluid_synth_set_chorus(synth, chorus_wet > 0.001 ? 3 : 0, chorus_wet, 0.3, 8.0, FLUID_CHORUS_MOD_SINE);
}

extern "C" JNIEXPORT void JNICALL
Java_expo_modules_tinplayernative_FluidSynthJni_shutdown(JNIEnv*, jclass) {
  std::lock_guard<std::mutex> lock(synth_mutex);
  if (synth) delete_fluid_synth(synth);
  if (settings) delete_fluid_settings(settings);
  synth = nullptr;
  settings = nullptr;
  soundfont_ids.clear();
}
