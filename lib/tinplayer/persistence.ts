import AsyncStorage from "@react-native-async-storage/async-storage";
import { createDefaultState, createDefaultTracks, MAX_TRACKS, MIN_TRACKS, type Performance, type Scene, type Song, type TinPlayerState, type Track } from "./model";

const STORAGE_KEY = "tinplayer.session.v1";

type RecordLike = Record<string, unknown>;
function asRecord(value: unknown): RecordLike { return value && typeof value === "object" && !Array.isArray(value) ? value as RecordLike : {}; }
function bounded(value: unknown, fallback: number, minimum: number, maximum: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(minimum, Math.min(maximum, value)) : fallback;
}
function boundedInteger(value: unknown, fallback: number, minimum: number, maximum: number): number {
  return Math.round(bounded(value, fallback, minimum, maximum));
}
function bool(value: unknown, fallback: boolean): boolean { return typeof value === "boolean" ? value : fallback; }
function choice<T extends string>(value: unknown, options: readonly T[], fallback: T): T { return typeof value === "string" && options.includes(value as T) ? value as T : fallback; }

function migrateTrack(candidate: Partial<Track> | undefined, index: number): Track {
  const fallback = createDefaultTracks()[index] ?? createDefaultTracks()[0];
  const source = (candidate ?? {}) as RecordLike;
  const midiLowNote = boundedInteger(source.midiLowNote, 0, 0, 126);
  const midiHighNote = Math.max(midiLowNote + 1, boundedInteger(source.midiHighNote, 127, 1, 127));
  const legacyFx = asRecord(source.fx);
  const legacyReverb = asRecord(legacyFx.reverb);
  const legacyDelay = asRecord(legacyFx.delay);
  const oldReverb = typeof legacyFx.reverb === "number" ? bounded(legacyFx.reverb, fallback.fx.reverb.amount, 0, 100) : undefined;
  const oldDelay = typeof legacyFx.delay === "number" ? bounded(legacyFx.delay, fallback.fx.delay.amount, 0, 100) : undefined;
  const reverb = { ...fallback.fx.reverb, ...legacyReverb };
  const delay = { ...fallback.fx.delay, ...legacyDelay };
  if (oldReverb !== undefined) reverb.amount = oldReverb;
  if (oldDelay !== undefined) delay.amount = oldDelay;
  const chorus = { ...fallback.fx.chorus, ...asRecord(legacyFx.chorus) };
  const compressor = { ...fallback.fx.compressor, ...asRecord(legacyFx.compressor) };
  const eqSource = asRecord(source.eq);
  const eqSettings = { ...fallback.eq, ...asRecord(eqSource) };
  if (typeof eqSettings.low === "number") eqSettings.low = bounded(eqSettings.low, 0, -12, 12);
  if (typeof eqSettings.mid === "number") eqSettings.mid = bounded(eqSettings.mid, 0, -12, 12);
  if (typeof eqSettings.high === "number") eqSettings.high = bounded(eqSettings.high, 0, -12, 12);
  return {
    ...fallback,
    ...source,
    id: typeof source.id === "string" ? source.id : fallback.id,
    midiChannel: boundedInteger(source.midiChannel, fallback.midiChannel, 1, 16),
    midiEnabled: bool(source.midiEnabled, true),
    midiDeviceKey: typeof source.midiDeviceKey === "string" ? source.midiDeviceKey : null,
    octaveShift: boundedInteger(source.octaveShift, 0, -4, 4),
    midiLowNote,
    midiHighNote,
    pitchBendRange: boundedInteger(source.pitchBendRange, 2, 0, 24),
    soundFontId: typeof source.soundFontId === "string" ? source.soundFontId : null,
    soundFontName: typeof source.soundFontName === "string" ? source.soundFontName : null,
    soundFontPath: typeof source.soundFontPath === "string" ? source.soundFontPath : null,
    eq: {
      enabled: bool(eqSettings.enabled, true),
      highPassHz: boundedInteger(eqSettings.highPassHz, 20, 20, 1000),
      low: bounded(eqSettings.low, 0, -12, 12), mid: bounded(eqSettings.mid, 0, -12, 12), high: bounded(eqSettings.high, 0, -12, 12),
      lowPassHz: boundedInteger(eqSettings.lowPassHz, 20_000, 2_000, 20_000),
    },
    fx: {
      reverb: { enabled: bool(reverb.enabled, oldReverb === undefined || oldReverb > 0), type: choice(reverb.type, ["room", "hall", "plate"] as const, "room"), amount: bounded(reverb.amount, fallback.fx.reverb.amount, 0, 100), size: bounded(reverb.size, 45, 0, 100), decay: bounded(reverb.decay, 2.2, 0.1, 12), damping: bounded(reverb.damping, 45, 0, 100), preDelay: bounded(reverb.preDelay, 18, 0, 100) },
      delay: { enabled: bool(delay.enabled, oldDelay !== undefined && oldDelay > 0), type: choice(delay.type, ["stereo", "pingPong", "tape"] as const, "stereo"), amount: bounded(delay.amount, 0, 0, 100), time: bounded(delay.time, 360, 1, 2000), feedback: bounded(delay.feedback, 28, 0, 95), tone: bounded(delay.tone, 70, 0, 100) },
      chorus: { enabled: bool(chorus.enabled, false), amount: bounded(chorus.amount, 18, 0, 100), rate: bounded(chorus.rate, 0.8, 0.1, 5), depth: bounded(chorus.depth, 6, 0, 20), voices: boundedInteger(chorus.voices, 3, 1, 8) },
      compressor: { enabled: bool(compressor.enabled, false), threshold: bounded(compressor.threshold, -18, -60, 0), ratio: bounded(compressor.ratio, 3, 1, 20), attack: bounded(compressor.attack, 12, 0.1, 100), release: bounded(compressor.release, 140, 10, 1000), makeup: bounded(compressor.makeup, 0, 0, 24) },
    },
  };
}

function migrateScene(scene: Scene): Scene {
  const tracks = Array.isArray(scene.tracks) ? scene.tracks.slice(0, MAX_TRACKS).map((track, index) => migrateTrack(track, index)) : createDefaultTracks();
  return { ...scene, tracks: tracks.length >= MIN_TRACKS ? tracks : createDefaultTracks() };
}

function migratePerformance(performance: Performance): Performance {
  return { ...performance, songs: Array.isArray(performance.songs) ? performance.songs.map((song: Song) => ({ ...song, scenes: Array.isArray(song.scenes) ? song.scenes.map(migrateScene) : [] })) : [] };
}

export async function loadTinPlayerState(): Promise<TinPlayerState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<TinPlayerState>;
    if (!Array.isArray(parsed.performances) || !Array.isArray(parsed.tracks) || parsed.tracks.length < MIN_TRACKS || parsed.tracks.length > MAX_TRACKS) return createDefaultState();
    return {
      ...createDefaultState(), ...parsed,
      midiMasterVolumeCc: parsed.midiMasterVolumeCc === null ? null : boundedInteger(parsed.midiMasterVolumeCc, 7, 0, 127),
      tracks: parsed.tracks.map((track, index) => migrateTrack(track, index)),
      performances: parsed.performances.map(migratePerformance),
      midiMappings: parsed.midiMappings && typeof parsed.midiMappings === "object" ? parsed.midiMappings : {},
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites.filter((x): x is string => typeof x === "string") : [],
    };
  } catch { return createDefaultState(); }
}

export async function saveTinPlayerState(state: TinPlayerState): Promise<void> { await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
export async function resetTinPlayerState(): Promise<TinPlayerState> { const state = createDefaultState(); await saveTinPlayerState(state); return state; }
