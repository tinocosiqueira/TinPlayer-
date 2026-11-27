import { describe, expect, it } from "vitest";
import { clamp, createDefaultState } from "../lib/tinplayer/model";

describe("TinPlayer session model", () => {
  it("starts with ten independent mixer tracks and MIDI channels", () => {
    const state = createDefaultState();
    expect(state.tracks).toHaveLength(10);
    expect(new Set(state.tracks.map(track => track.id)).size).toBe(10);
    expect(state.tracks.map(track => track.midiChannel)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("starts with performance → song → scenes and a restorable track snapshot", () => {
    const state = createDefaultState();
    const performance = state.performances[0];
    const song = performance.songs[0];
    const scene = song.scenes[0];
    expect(performance.name).toBe("Culto Moderno");
    expect(song.scenes.length).toBeGreaterThan(1);
    expect(scene.tracks).toHaveLength(10);
    expect(scene.bpm).toBe(120);
    expect(scene.tracks[0].instrument).toBe("Grand Piano");
  });

  it("clamps mixer values to their supported range", () => {
    expect(clamp(-10)).toBe(0);
    expect(clamp(45)).toBe(45);
    expect(clamp(180)).toBe(100);
    expect(clamp(-30, -100, 100)).toBe(-30);
  });
});
