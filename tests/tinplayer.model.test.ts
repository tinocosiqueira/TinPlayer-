import { describe, expect, it } from "vitest";
import { clamp, cloneTrack, createDefaultState, createTrack, swapTracks } from "../lib/tinplayer/model";

describe("TinPlayer session model", () => {
  it("starts with ten independent mixer tracks and MIDI channels", () => {
    const state = createDefaultState();
    expect(state.tracks).toHaveLength(10);
    expect(new Set(state.tracks.map(track => track.id)).size).toBe(10);
    expect(state.tracks.map(track => track.midiChannel)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(state.tracks[0]).toMatchObject({ midiEnabled: true, midiDeviceKey: null, octaveShift: 0, midiLowNote: 0, midiHighNote: 127, pitchBendRange: 2, soundFontId: null });
    expect(state.midiMasterVolumeCc).toBe(7);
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

  it("provides the five track FX sections and independent nested defaults", () => {
    const first = createDefaultState().tracks[0];
    const second = createDefaultState().tracks[1];
    expect(first.fx.reverb).toMatchObject({ type: "room", enabled: true, amount: 22 });
    expect(first.fx.delay).toMatchObject({ type: "stereo", time: 360 });
    expect(first.fx.chorus).toHaveProperty("depth");
    expect(first.fx.compressor).toHaveProperty("threshold");
    expect(first.eq).toMatchObject({ enabled: true, highPassHz: 20, low: 0, mid: 0, high: 0, lowPassHz: 20_000 });

    first.fx.reverb.amount = 71;
    first.fx.delay.feedback = 60;
    first.eq.low = -4;
    expect(second.fx.reverb.amount).not.toBe(71);
    expect(second.fx.delay.feedback).not.toBe(60);
    expect(second.eq.low).toBe(0);
    expect(cloneTrack(first).fx.reverb).not.toBe(first.fx.reverb);
  });

  it("creates distinct tracks up to sixteen and reuses a freed label after deletion", () => {
    let tracks = createDefaultState().tracks;
    for (let index = tracks.length; index < 16; index += 1) tracks = [...tracks, createTrack(tracks)];
    expect(tracks).toHaveLength(16);
    expect(new Set(tracks.map(track => track.id)).size).toBe(16);
    const remaining = tracks.filter((_, index) => index !== 4);
    const replacement = createTrack(remaining);
    expect(replacement.id).not.toBe(remaining[0].id);
    expect(remaining.some(track => track.name === replacement.name)).toBe(false);
    expect([...remaining, replacement]).toHaveLength(16);
  });

  it("swaps track positions without losing track identity", () => {
    const tracks = createDefaultState().tracks;
    const reordered = swapTracks(tracks, 0, 1);
    expect(reordered[0].id).toBe(tracks[1].id);
    expect(reordered[1].id).toBe(tracks[0].id);
    expect(swapTracks(tracks, -1, 0)).toBe(tracks);
  });

  it("clamps mixer values to their supported range", () => {
    expect(clamp(-10)).toBe(0);
    expect(clamp(45)).toBe(45);
    expect(clamp(180)).toBe(100);
    expect(clamp(-30, -100, 100)).toBe(-30);
  });
});
