import { EventEmitter, requireOptionalNativeModule } from "expo-modules-core";

export type MidiDeviceInfo = {
  id: number;
  key: string;
  name: string;
  manufacturer: string;
  product: string;
  inputPorts: number;
  outputPorts: number;
};

export type MidiMessage = {
  status: number;
  command: number;
  channel: number;
  data1: number;
  data2: number;
  timestamp: number;
  dispatchDelayMs: number;
  deviceId: number;
  deviceKey: string;
};

export type SoundFontEntry = {
  id: string;
  name: string;
  path: string;
  format: "SF2" | "SF3";
  sizeBytes: number;
  persistentUri?: string;
};

export type AudioDiagnostics = {
  sampleRate: number;
  framesPerBurst: number;
  renderFrames: number;
  bufferFrames: number;
  bufferCapacityFrames: number;
  bufferDurationMs: number;
  renderBlockDurationMs: number;
  underruns: number;
  lowLatencyRequested: boolean;
  requestedBufferFrames: number;
  deviceFramesPerBurst: number;
  routedDevice: string;
};

type NativeTinPlayerModule = {
  hasNotificationPolicyAccess(): boolean;
  openNotificationPolicySettings(): Promise<boolean>;
  setDoNotDisturbEnabled(enabled: boolean): boolean;
  startAudio(): Promise<boolean>;
  importSoundFont(uri: string): Promise<SoundFontEntry>;
  importSoundFontToDirectory(uri: string, directoryUri: string): Promise<SoundFontEntry>;
  getDocumentDisplayName(uri: string): Promise<string>;
  getInitialSharedFileUri(): string | null;
  listSoundFonts(): Promise<SoundFontEntry[]>;
  assignSoundFont(trackIndex: number, path: string): Promise<boolean>;
  configureTrackMidi(trackIndex: number, enabled: boolean, channel: number, octaveShift: number, lowNote: number, highNote: number, pitchBendRange: number, deviceId: number): void;
  setTrackMidiRouting(channels: number[]): void;
  configureEffects(reverb: number, chorus: number): void;
  setMasterVolume(percent: number): void;
  setMasterVolumeMidiCc(cc: number): void;
  getAudioDiagnostics(): Promise<AudioDiagnostics>;
  getAudioBufferPreference(): number;
  configureAudioBuffer(frames: number): boolean;
  playTestTone(note: number, durationMs: number): void;
  stopAudio(): void;
  scanMidiDevices(): Promise<MidiDeviceInfo[]>;
  connectMidiOutputPort(deviceId: number, portNumber: number): Promise<boolean>;
  disconnectMidi(deviceId: number): void;
};

type TinPlayerEvents = {
  onMidiMessage: (message: MidiMessage) => void;
  onMidiDevicesChanged: () => void;
  onSharedFileReceived: (event: { uri: string }) => void;
};

const nativeModule = requireOptionalNativeModule<NativeTinPlayerModule>("TinPlayerNative");
// Expo native modules are emitters themselves (SDK 52+); cast adds the event map at type level.
const emitter = nativeModule as (EventEmitter<TinPlayerEvents> | null);

export const tinPlayerNative = {
  isAvailable: Boolean(nativeModule),
  hasNotificationPolicyAccess() {
    return nativeModule ? nativeModule.hasNotificationPolicyAccess() : false;
  },
  async openNotificationPolicySettings() {
    return nativeModule ? nativeModule.openNotificationPolicySettings() : false;
  },
  setDoNotDisturbEnabled(enabled: boolean) {
    return nativeModule ? nativeModule.setDoNotDisturbEnabled(enabled) : false;
  },
  async startAudio() {
    if (!nativeModule) return false;
    return nativeModule.startAudio();
  },
  async importSoundFont(uri: string) {
    if (!nativeModule) throw new Error("Módulo Android não disponível");
    return nativeModule.importSoundFont(uri);
  },
  async importSoundFontToDirectory(uri: string, directoryUri: string) {
    if (!nativeModule) throw new Error("Módulo Android não disponível");
    return nativeModule.importSoundFontToDirectory(uri, directoryUri);
  },
  async getDocumentDisplayName(uri: string) {
    if (!nativeModule) return "";
    return nativeModule.getDocumentDisplayName(uri);
  },
  getInitialSharedFileUri() {
    return nativeModule ? nativeModule.getInitialSharedFileUri() : null;
  },
  async listSoundFonts() {
    return nativeModule ? nativeModule.listSoundFonts() : [];
  },
  async assignSoundFont(trackIndex: number, path: string) {
    return nativeModule ? nativeModule.assignSoundFont(trackIndex, path) : false;
  },
  configureTrackMidi(trackIndex: number, enabled: boolean, channel: number, octaveShift: number, lowNote: number, highNote: number, pitchBendRange: number, deviceId: number) {
    nativeModule?.configureTrackMidi(trackIndex, enabled, channel, octaveShift, lowNote, highNote, pitchBendRange, deviceId);
  },
  setTrackMidiRouting(channels: number[]) {
    nativeModule?.setTrackMidiRouting(channels);
  },
  configureEffects(reverb: number, chorus: number) {
    nativeModule?.configureEffects(reverb, chorus);
  },
  setMasterVolume(percent: number) {
    nativeModule?.setMasterVolume(percent);
  },
  setMasterVolumeMidiCc(cc: number) {
    nativeModule?.setMasterVolumeMidiCc(cc);
  },
  async getAudioDiagnostics() {
    if (!nativeModule) return null;
    return nativeModule.getAudioDiagnostics();
  },
  getAudioBufferPreference() {
    return nativeModule ? nativeModule.getAudioBufferPreference() : 0;
  },
  configureAudioBuffer(frames: number) {
    return nativeModule ? nativeModule.configureAudioBuffer(frames) : false;
  },
  stopAudio() {
    nativeModule?.stopAudio();
  },
  playTestTone(note = 69, durationMs = 700) {
    nativeModule?.playTestTone(note, durationMs);
  },
  async scanMidiDevices() {
    return nativeModule ? nativeModule.scanMidiDevices() : [];
  },
  async connectMidiOutputPort(deviceId: number, portNumber: number) {
    return nativeModule ? nativeModule.connectMidiOutputPort(deviceId, portNumber) : false;
  },
  disconnectMidi(deviceId: number) {
    nativeModule?.disconnectMidi(deviceId);
  },
  addMidiMessageListener(listener: (message: MidiMessage) => void) {
    return emitter?.addListener("onMidiMessage", listener) ?? { remove() {} };
  },
  addMidiDevicesChangedListener(listener: () => void) {
    return emitter?.addListener("onMidiDevicesChanged", listener) ?? { remove() {} };
  },
  addSharedFileReceivedListener(listener: (uri: string) => void) {
    return emitter?.addListener("onSharedFileReceived", event => listener(event.uri)) ?? { remove() {} };
  },
};
