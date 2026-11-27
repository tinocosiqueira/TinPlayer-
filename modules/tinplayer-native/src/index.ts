import { EventEmitter, requireOptionalNativeModule } from "expo-modules-core";

export type MidiDeviceInfo = {
  id: number;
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
};

type NativeTinPlayerModule = {
  startAudio(): Promise<boolean>;
  loadSoundFont(uri: string): Promise<{ id: number; path: string }>;
  setTrackMidiRouting(channels: number[]): void;
  configureEffects(reverb: number, chorus: number): void;
  playTestTone(note: number, durationMs: number): void;
  stopAudio(): void;
  scanMidiDevices(): Promise<MidiDeviceInfo[]>;
  connectMidiOutputPort(deviceId: number, portNumber: number): Promise<boolean>;
  disconnectMidi(deviceId: number): void;
};

type TinPlayerEvents = {
  onMidiMessage: (message: MidiMessage) => void;
  onMidiDevicesChanged: () => void;
};

const nativeModule = requireOptionalNativeModule<NativeTinPlayerModule>("TinPlayerNative");
// Expo native modules are emitters themselves (SDK 52+); cast adds the event map at type level.
const emitter = nativeModule as (EventEmitter<TinPlayerEvents> | null);

export const tinPlayerNative = {
  isAvailable: Boolean(nativeModule),
  async startAudio() {
    if (!nativeModule) return false;
    return nativeModule.startAudio();
  },
  async loadSoundFont(uri: string) {
    if (!nativeModule) throw new Error("Módulo Android não disponível");
    return nativeModule.loadSoundFont(uri);
  },
  setTrackMidiRouting(channels: number[]) {
    nativeModule?.setTrackMidiRouting(channels);
  },
  configureEffects(reverb: number, chorus: number) {
    nativeModule?.configureEffects(reverb, chorus);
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
};
