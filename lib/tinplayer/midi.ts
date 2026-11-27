import type { Track } from "./model";

/** Returns the note a track should sound for a zero-based MIDI channel, or null when filtered. */
export function routeMidiNote(track: Track, incomingChannel: number, incomingNote: number, sourceDeviceKey?: string | null): number | null {
  if (!track.midiEnabled || incomingChannel < 0 || incomingChannel > 15 || incomingChannel + 1 !== track.midiChannel) return null;
  if (track.midiDeviceKey !== null && track.midiDeviceKey !== sourceDeviceKey) return null;
  if (incomingNote < track.midiLowNote || incomingNote > track.midiHighNote || incomingNote < 0 || incomingNote > 127) return null;
  return Math.max(0, Math.min(127, incomingNote + track.octaveShift * 12));
}
