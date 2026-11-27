import { describe, expect, it } from "vitest";
import { createDefaultTracks } from "../lib/tinplayer/model";
import { routeMidiNote } from "../lib/tinplayer/midi";

describe("per-track MIDI note routing", () => {
  it("routes only the assigned channel and applies octave shift", () => {
    const track = { ...createDefaultTracks()[0], midiChannel: 3, octaveShift: -1 };
    expect(routeMidiNote(track, 2, 60)).toBe(48);
    expect(routeMidiNote(track, 1, 60)).toBeNull();
  });

  it("routes only from the track's selected controller when one is assigned", () => {
    const track = { ...createDefaultTracks()[0], midiDeviceKey: "usb:keyboard-a" };
    expect(routeMidiNote(track, 0, 60, "usb:keyboard-a")).toBe(60);
    expect(routeMidiNote(track, 0, 60, "usb:keyboard-b")).toBeNull();
    expect(routeMidiNote({ ...track, midiDeviceKey: null }, 0, 60, "usb:keyboard-b")).toBe(60);
  });

  it("filters disabled tracks and notes outside the configured range", () => {
    const track = { ...createDefaultTracks()[0], midiLowNote: 48, midiHighNote: 84 };
    expect(routeMidiNote({ ...track, midiEnabled: false }, 0, 60)).toBeNull();
    expect(routeMidiNote(track, 0, 47)).toBeNull();
    expect(routeMidiNote(track, 0, 85)).toBeNull();
  });

  it("clamps octave-shifted notes to MIDI's 0–127 range", () => {
    const track = { ...createDefaultTracks()[0], octaveShift: 4 };
    expect(routeMidiNote(track, 0, 120)).toBe(127);
  });
});
