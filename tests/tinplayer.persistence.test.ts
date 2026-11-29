import { afterEach, describe, expect, it, vi } from "vitest";

const { storage } = vi.hoisted(() => ({ storage: new Map<string, string>() }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => { storage.set(key, value); },
    removeItem: async (key: string) => { storage.delete(key); },
  },
}));

import { loadTinPlayerState, resetTinPlayerState, saveTinPlayerState } from "../lib/tinplayer/persistence";
import { createDefaultState } from "../lib/tinplayer/model";

afterEach(() => storage.clear());

describe("TinPlayer local persistence", () => {
  it("round-trips mixer, MIDI channel, performance, song and scene data", async () => {
    const state = createDefaultState();
    state.tracks[0].volume = 31;
    state.tracks[0].midiChannel = 6;
    state.tracks[0].midiEnabled = false;
    state.tracks[0].midiDeviceKey = "usb:controller-a";
    state.tracks[0].octaveShift = -2;
    state.tracks[0].midiLowNote = 36;
    state.tracks[0].midiHighNote = 96;
    state.tracks[0].pitchBendRange = 12;
    state.tracks[0].soundFontId = "sf-test";
    state.tracks[0].soundFontName = "Local Bank.sf2";
    state.tracks[0].soundFontPath = "/private/soundfonts/Local Bank.sf2";
    state.tracks[0].fx.reverb.type = "plate";
    state.tracks[0].fx.reverb.decay = 5.4;
    state.tracks[0].fx.delay.type = "pingPong";
    state.tracks[0].fx.delay.feedback = 64;
    state.tracks[0].fx.chorus.enabled = true;
    state.tracks[0].fx.compressor.ratio = 5;
    state.tracks[0].eq.highPassHz = 80;
    state.tracks[0].eq.low = -5;
    state.tracks[0].eq.lowPassHz = 16_000;
    state.bpm = 128;
    state.midiMasterVolumeCc = 11;
    state.midiMappings["track-1:solo"] = { cc: 20, channel: 1, trackId: "track-1", control: "solo" };
    state.midiMappings["master:masterVolume"] = { cc: 21, channel: 1, trackId: "master", control: "masterVolume" };
    state.midiMappings["scene-1:scene"] = { cc: 3, channel: 1, trackId: "scene-1", control: "scene", kind: "program" };
    state.activeSceneId = "scene-2";
    state.performances[0].songs[0].scenes[1].masterVolume = 42;

    await saveTinPlayerState(state);
    const loaded = await loadTinPlayerState();

    expect(loaded.tracks[0].volume).toBe(31);
    expect(loaded.tracks[0].midiChannel).toBe(6);
    expect(loaded.tracks[0]).toMatchObject({ midiEnabled: false, midiDeviceKey: "usb:controller-a", octaveShift: -2, midiLowNote: 36, midiHighNote: 96, pitchBendRange: 12, soundFontId: "sf-test", soundFontName: "Local Bank.sf2", soundFontPath: "/private/soundfonts/Local Bank.sf2" });
    expect(loaded.tracks[0].fx).toMatchObject({ reverb: { type: "plate", amount: 22, decay: 5.4 }, delay: { type: "pingPong", amount: 0, feedback: 64 }, chorus: { enabled: true }, compressor: { ratio: 5 } });
    expect(loaded.tracks[0].eq).toMatchObject({ enabled: true, highPassHz: 80, low: -5, lowPassHz: 16_000 });
    expect(loaded.bpm).toBe(128);
    expect(loaded.midiMasterVolumeCc).toBe(11);
    expect(loaded.midiMappings["track-1:solo"]).toMatchObject({ cc: 20, control: "solo" });
    expect(loaded.midiMappings["master:masterVolume"]).toMatchObject({ cc: 21, control: "masterVolume" });
    expect(loaded.midiMappings["scene-1:scene"]).toMatchObject({ cc: 3, control: "scene", kind: "program" });
    expect(loaded.activeSceneId).toBe("scene-2");
    expect(loaded.performances[0].songs[0].scenes[1].masterVolume).toBe(42);
  });

  it("round-trips sessions with 11 and 16 tracks and preserves scene snapshots", async () => {
    for (const count of [11, 16]) {
      storage.clear();
      const state = createDefaultState();
      while (state.tracks.length < count) {
        const n = state.tracks.length + 1;
        state.tracks.push({ ...state.tracks[0], id: `track-${n}`, name: `Pista ${n}` });
      }
      state.performances[0].songs[0].scenes[0].tracks = state.tracks.map(track => ({ ...track, eq: { ...track.eq }, fx: { ...track.fx } }));
      await saveTinPlayerState(state);
      const loaded = await loadTinPlayerState();
      expect(loaded.tracks).toHaveLength(count);
      expect(loaded.performances[0].songs[0].scenes[0].tracks).toHaveLength(count);
    }
  });

  it("falls back to defaults for malformed session data", async () => {
    storage.set("tinplayer.session.v1", "{not json");
    const loaded = await loadTinPlayerState();
    expect(loaded.tracks).toHaveLength(10);
    expect(loaded.activePerformanceId).toBe("performance-1");
  });

  it("migrates older tracks that predate MIDI and SoundFont fields", async () => {
    const old = createDefaultState();
    const stripNewFields = (track: Record<string, unknown>) => {
      const copy = { ...track };
      delete copy.midiEnabled;
      delete copy.midiDeviceKey;
      delete copy.octaveShift;
      delete copy.midiLowNote;
      delete copy.midiHighNote;
      delete copy.pitchBendRange;
      delete copy.soundFontId;
      delete copy.soundFontName;
      delete copy.soundFontPath;
      return copy;
    };
    const toLegacy = (track: Record<string, unknown>) => ({ ...track, fx: { delay: 37, reverb: 63 }, eq: { low: -2, mid: 3, high: 5 } });
    const legacy = {
      ...old,
      tracks: old.tracks.map(track => toLegacy(stripNewFields(track))),
      performances: old.performances.map(performance => ({
        ...performance,
        songs: performance.songs.map(song => ({
          ...song,
          scenes: song.scenes.map(scene => ({ ...scene, tracks: scene.tracks.map(track => toLegacy(stripNewFields(track))) })),
        })),
      })),
    };
    storage.set("tinplayer.session.v1", JSON.stringify(legacy));

    const loaded = await loadTinPlayerState();
    expect(loaded.tracks[0]).toMatchObject({ midiEnabled: true, midiDeviceKey: null, octaveShift: 0, midiLowNote: 0, midiHighNote: 127, pitchBendRange: 2, soundFontId: null, soundFontPath: null });
    expect(loaded.tracks[0].fx).toMatchObject({ reverb: { amount: 63, type: "room", decay: 2.2 }, delay: { amount: 37, type: "stereo", time: 360 } });
    expect(loaded.tracks[0].eq).toMatchObject({ highPassHz: 20, low: -2, mid: 3, high: 5, lowPassHz: 20_000 });
    expect(loaded.midiMasterVolumeCc).toBe(7);
    expect(loaded.performances[0].songs[0].scenes[0].tracks[0]).toMatchObject({ midiEnabled: true, pitchBendRange: 2, soundFontName: null, fx: { reverb: { amount: 63 }, delay: { amount: 37 } } });
  });

  it("writes a fresh demonstration state when reset", async () => {
    storage.set("tinplayer.session.v1", "{}");
    const reset = await resetTinPlayerState();
    expect(reset.tracks).toHaveLength(10);
    expect((await loadTinPlayerState()).tracks).toHaveLength(10);
  });
});
