export type ReverbType = "room" | "hall" | "plate";
export type DelayType = "stereo" | "pingPong" | "tape";

export type TrackFx = {
  reverb: { enabled: boolean; type: ReverbType; amount: number; size: number; decay: number; damping: number; preDelay: number };
  delay: { enabled: boolean; type: DelayType; amount: number; time: number; feedback: number; tone: number };
  chorus: { enabled: boolean; amount: number; rate: number; depth: number; voices: number };
  compressor: { enabled: boolean; threshold: number; ratio: number; attack: number; release: number; makeup: number };
  eq: { enabled: boolean; highPassHz: number; low: number; mid: number; high: number; lowPassHz: number };
};

export type FxPageName = keyof TrackFx;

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
  midiEnabled: boolean;
  midiDeviceKey: string | null;
  octaveShift: number;
  midiLowNote: number;
  midiHighNote: number;
  pitchBendRange: number;
  soundFontId: string | null;
  soundFontName: string | null;
  soundFontPath: string | null;
  eq: TrackFx["eq"];
  fx: Omit<TrackFx, "eq">;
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
export type MidiLearnControl = "volume" | "pan" | "reverb" | "delay" | "solo" | "mute" | "masterVolume" | "scene";
export type MidiMapping = { cc: number; channel: number; trackId: string; control: MidiLearnControl; kind?: "cc" | "program" };

export type TinPlayerState = {
  performances: Performance[];
  activePerformanceId: string;
  activeSongId: string;
  activeSceneId: string;
  tracks: Track[];
  bpm: number;
  masterVolume: number;
  midiMasterVolumeCc: number | null;
  isPlaying: boolean;
  midiMappings: Record<string, MidiMapping>;
  favorites: string[];
};

export const MIN_TRACKS = 1;
export const MAX_TRACKS = 16;

export const trackColors = ["#9333EA", "#2563EB", "#0D9488", "#4D9B45", "#E87918", "#7C6BA4", "#64748B", "#168B91", "#CF4F88", "#A37432"];

export function createDefaultFx(): Omit<TrackFx, "eq"> {
  return {
    reverb: { enabled: true, type: "room", amount: 22, size: 45, decay: 2.2, damping: 45, preDelay: 18 },
    delay: { enabled: false, type: "stereo", amount: 0, time: 360, feedback: 28, tone: 70 },
    chorus: { enabled: false, amount: 18, rate: 0.8, depth: 6, voices: 3 },
    compressor: { enabled: false, threshold: -18, ratio: 3, attack: 12, release: 140, makeup: 0 },
  };
}

export function createDefaultTracks(): Track[] {
  const names = ["Pista 1", "Pista 2", "Pista 3", "Pista 4", "Pista 5", "Pista 6", "Pista 7", "Pista 8", "Pista 9", "Pista 10"];
  const instruments = ["Grand Piano", "Strings Ens.", "Warm Pad", "Electric Bass", "Brass Section", "Drum Kit", "Choir", "Lead Synth", "Sample Player", "Instrumento"];
  return names.map((name, i) => {
    const fx = createDefaultFx();
    fx.reverb.amount = i < 3 ? 22 : 10;
    if (i === 7) { fx.delay.enabled = true; fx.delay.amount = 18; }
    return {
      id: `track-${i + 1}`, name, instrument: instruments[i], color: trackColors[i], volume: i < 3 ? 72 : 58,
      muted: false, solo: false, pan: 0, midiChannel: (i % 10) + 1,
      midiEnabled: true, midiDeviceKey: null, octaveShift: 0, midiLowNote: 0, midiHighNote: 127, pitchBendRange: 2,
      soundFontId: null, soundFontName: null, soundFontPath: null,
      eq: { enabled: true, highPassHz: 20, low: 0, mid: 0, high: 0, lowPassHz: 20_000 }, fx,
    };
  });
}

export function createTrack(existingTracks: Track[]): Track {
  const used = new Set(existingTracks.map(track => track.id));
  let suffix = 1;
  while (used.has(`track-${suffix}`)) suffix += 1;
  const index = existingTracks.length;
  let nameNumber = 1;
  while (existingTracks.some(track => track.name === `Pista ${nameNumber}`)) nameNumber += 1;
  const template = createDefaultTracks()[index % 10];
  return { ...template, id: `track-${suffix}`, name: `Pista ${nameNumber}`, color: trackColors[index % trackColors.length], midiChannel: (index % 16) + 1, eq: { ...template.eq }, fx: { ...template.fx, reverb: { ...template.fx.reverb }, delay: { ...template.fx.delay }, chorus: { ...template.fx.chorus }, compressor: { ...template.fx.compressor } } };
}

export function cloneTrack(track: Track): Track {
  return { ...track, eq: { ...track.eq }, fx: { reverb: { ...track.fx.reverb }, delay: { ...track.fx.delay }, chorus: { ...track.fx.chorus }, compressor: { ...track.fx.compressor } } };
}

export function createDefaultState(): TinPlayerState {
  const tracks = createDefaultTracks();
  const scene: Scene = { id: "scene-1", name: "Worship Pad", bpm: 120, tracks: tracks.map(cloneTrack), masterVolume: 76 };
  return {
    performances: [{ id: "performance-1", name: "Culto Moderno", songs: [{ id: "song-1", name: "Música 01", scenes: [scene, { ...scene, id: "scene-2", name: "Refrão", bpm: 124 }, { ...scene, id: "scene-3", name: "Final", bpm: 118 }] }] }],
    activePerformanceId: "performance-1", activeSongId: "song-1", activeSceneId: "scene-1",
    tracks, bpm: 120, masterVolume: 76, midiMasterVolumeCc: 7, isPlaying: false, midiMappings: {}, favorites: [],
  };
}

export function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

/** Troca duas posições sem alterar a identidade/persistência das pistas. */
export function swapTracks(tracks: Track[], from: number, to: number): Track[] {
  if (from < 0 || to < 0 || from >= tracks.length || to >= tracks.length || from === to) return tracks;
  const next = [...tracks]; [next[from], next[to]] = [next[to], next[from]]; return next;
}
