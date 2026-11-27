import AsyncStorage from "@react-native-async-storage/async-storage";
import { createDefaultState, type TinPlayerState } from "./model";

const STORAGE_KEY = "tinplayer.session.v1";

export async function loadTinPlayerState(): Promise<TinPlayerState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as TinPlayerState;
    if (!Array.isArray(parsed.performances) || !Array.isArray(parsed.tracks) || parsed.tracks.length !== 10) {
      return createDefaultState();
    }
    return parsed;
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
