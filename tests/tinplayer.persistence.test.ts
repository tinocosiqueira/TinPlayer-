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
    state.bpm = 128;
    state.activeSceneId = "scene-2";
    state.performances[0].songs[0].scenes[1].masterVolume = 42;

    await saveTinPlayerState(state);
    const loaded = await loadTinPlayerState();

    expect(loaded.tracks[0].volume).toBe(31);
    expect(loaded.tracks[0].midiChannel).toBe(6);
    expect(loaded.bpm).toBe(128);
    expect(loaded.activeSceneId).toBe("scene-2");
    expect(loaded.performances[0].songs[0].scenes[1].masterVolume).toBe(42);
  });

  it("falls back to defaults for malformed session data", async () => {
    storage.set("tinplayer.session.v1", "{not json");
    const loaded = await loadTinPlayerState();
    expect(loaded.tracks).toHaveLength(10);
    expect(loaded.activePerformanceId).toBe("performance-1");
  });

  it("writes a fresh demonstration state when reset", async () => {
    storage.set("tinplayer.session.v1", "{}");
    const reset = await resetTinPlayerState();
    expect(reset.tracks).toHaveLength(10);
    expect((await loadTinPlayerState()).tracks).toHaveLength(10);
  });
});
