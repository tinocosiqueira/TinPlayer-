export type Track = {
  id: string;
  name: string;
  instrument: string;
  color: string;
  volume: number;
  muted: boolean;
  solo: boolean;
  pan: number;
  midiChannel: number;
  eq: { low: number; mid: number; high: number };
  fx: { delay: number; reverb: number };
};

export type Scene = {
  id: string;
  name: string;
  bpm: number;
  tracks: Track[];
  masterVolume: number;
};

export type Song = { id: string; name: string; scenes: Scene[] };
export type Performance = { id: string; name: string; songs: Song[] };

export type TinPlayerState = {
  performances: Performance[];
  activePerformanceId: string;
  activeSongId: string;
  activeSceneId: string;
  tracks: Track[];
  bpm: number;
  masterVolume: number;
  isPlaying: boolean;
};

export const trackColors = ["#9333EA", "#2563EB", "#0D9488", "#4D9B45", "#E87918", "#7C6BA4", "#64748B", "#168B91", "#CF4F88", "#A37432"];

export function createDefaultTracks(): Track[] {
  const names = ["Pista 1", "Pista 2", "Pista 3", "Pista 4", "Pista 5", "Pista 6", "Pista 7", "Pista 8", "Pista 9", "Pista 10"];
  const instruments = ["Grand Piano", "Strings Ens.", "Warm Pad", "Electric Bass", "Brass Section", "Drum Kit", "Choir", "Lead Synth", "Sample Player", "Instrumento"];
  return names.map((name, i) => ({
    id: `track-${i + 1}`, name, instrument: instruments[i], color: trackColors[i], volume: i < 3 ? 72 : 58,
    muted: false, solo: false, pan: 0, midiChannel: (i % 10) + 1,
    eq: { low: 0, mid: 0, high: 0 }, fx: { delay: i === 7 ? 18 : 0, reverb: i < 3 ? 22 : 10 },
  }));
}

export function createDefaultState(): TinPlayerState {
  const tracks = createDefaultTracks();
  const scene: Scene = { id: "scene-1", name: "Worship Pad", bpm: 120, tracks: tracks.map(t => ({ ...t, eq: { ...t.eq }, fx: { ...t.fx } })), masterVolume: 76 };
  return {
    performances: [{ id: "performance-1", name: "Culto Moderno", songs: [{ id: "song-1", name: "Música 01", scenes: [scene, { ...scene, id: "scene-2", name: "Refrão", bpm: 124 }, { ...scene, id: "scene-3", name: "Final", bpm: 118 }] }] }],
    activePerformanceId: "performance-1", activeSongId: "song-1", activeSceneId: "scene-1",
    tracks, bpm: 120, masterVolume: 76, isPlaying: false,
  };
}

export function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}
