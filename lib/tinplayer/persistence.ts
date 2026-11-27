import AsyncStorage from "@react-native-async-storage/async-storage";
import { createDefaultState, createDefaultTracks, MAX_TRACKS, MIN_TRACKS, type Performance, type Scene, type Song, type TinPlayerState, type Track } from "./model";

const STORAGE_KEY = "tinplayer.session.v1";

function boundedInteger(value: unknown, fallback: number, minimum: number, maximum: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(minimum, Math.min(maximum, Math.round(value)))
    : fallback;
}

function migrateTrack(candidate: Partial<Track> | undefined, index: number): Track {
  const fallback = createDefaultTracks()[index] ?? createDefaultTracks()[0];
  const source = candidate ?? {};
  const midiLowNote = boundedInteger(source.midiLowNote, 0, 0, 126);
  const midiHighNote = Math.max(midiLowNote + 1, boundedInteger(source.midiHighNote, 127, 1, 127));
  return {
    ...fallback,
    ...source,
    id: source.id ?? fallback.id,
    midiChannel: boundedInteger(source.midiChannel, fallback.midiChannel, 1, 16),
    midiEnabled: typeof source.midiEnabled === "boolean" ? source.midiEnabled : true,
    midiDeviceKey: typeof source.midiDeviceKey === "string" ? source.midiDeviceKey : null,
    octaveShift: boundedInteger(source.octaveShift, 0, -4, 4),
    midiLowNote,
    midiHighNote,
    pitchBendRange: boundedInteger(source.pitchBendRange, 2, 0, 24),
    soundFontId: typeof source.soundFontId === "string" ? source.soundFontId : null,
    soundFontName: typeof source.soundFontName === "string" ? source.soundFontName : null,
    soundFontPath: typeof source.soundFontPath === "string" ? source.soundFontPath : null,
    eq: { ...fallback.eq, ...(source.eq ?? {}) },
    fx: { ...fallback.fx, ...(source.fx ?? {}) },
  };
}

function migrateScene(scene: Scene): Scene {
  const tracks = Array.isArray(scene.tracks) ? scene.tracks.slice(0, MAX_TRACKS).map((track, index) => migrateTrack(track, index)) : createDefaultTracks();
  return {
    ...scene,
    tracks: tracks.length >= MIN_TRACKS ? tracks : createDefaultTracks(),
  };
}

function migratePerformance(performance: Performance): Performance {
  return {
    ...performance,
    songs: Array.isArray(performance.songs)
      ? performance.songs.map((song: Song) => ({
          ...song,
          scenes: Array.isArray(song.scenes) ? song.scenes.map(migrateScene) : [],
        }))
      : [],
  };
}

export async function loadTinPlayerState(): Promise<TinPlayerState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<TinPlayerState>;
    if (!Array.isArray(parsed.performances) || !Array.isArray(parsed.tracks) || parsed.tracks.length < MIN_TRACKS || parsed.tracks.length > MAX_TRACKS) {
      return createDefaultState();
    }
    return {
      ...createDefaultState(),
      ...parsed,
      midiMasterVolumeCc: parsed.midiMasterVolumeCc === null ? null : boundedInteger(parsed.midiMasterVolumeCc, 7, 0, 127),
      tracks: parsed.tracks.map((track, index) => migrateTrack(track, index)),
      performances: parsed.performances.map(migratePerformance),
      midiMappings: parsed.midiMappings && typeof parsed.midiMappings === "object" ? parsed.midiMappings : {},
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites.filter((x): x is string => typeof x === "string") : [],
    };
  } catch {
    return createDefaultState();
  }
}

export async function saveTinPlayerState(state: TinPlayerState): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export async function resetTinPlayerState(): Promise<TinPlayerState> {
  const state = createDefaultState();
  await saveTinPlayerState(state);
  return state;
}
