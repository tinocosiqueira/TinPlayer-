import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import type { SoundFontEntry } from "tinplayer-native";

const DIRECTORY_KEY = "tinplayer.library.directory.v1";
const BACKUP_ROOT_KEY = "tinplayer.library.backupRoot.v1";
const BACKUP_URI_KEY = "tinplayer.library.backupUri.v1";

export async function getExternalLibraryDirectory(): Promise<string | null> {
  return AsyncStorage.getItem(DIRECTORY_KEY);
}

export async function setExternalLibraryDirectory(uri: string): Promise<void> {
  await AsyncStorage.setItem(DIRECTORY_KEY, uri);
}

export async function requestExternalLibraryDirectory(): Promise<string | null> {
  const result = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!result.granted) return null;
  await setExternalLibraryDirectory(result.directoryUri);
  return result.directoryUri;
}

export async function listSoundFontsInDirectory(
  rootUri: string,
  getDisplayName: (uri: string) => Promise<string>
): Promise<SoundFontEntry[]> {
  const queue: Array<{ uri: string; depth: number }> = [{ uri: rootUri, depth: 0 }];
  const seenDirectories = new Set<string>();
  const files: SoundFontEntry[] = [];
  const maximumEntries = 4_000;
  while (queue.length > 0 && files.length < maximumEntries) {
    const current = queue.shift()!;
    if (seenDirectories.has(current.uri) || current.depth > 10) continue;
    seenDirectories.add(current.uri);
    const children = await FileSystem.StorageAccessFramework.readDirectoryAsync(current.uri);
    for (const uri of children) {
      if (files.length >= maximumEntries) break;
      const info = await FileSystem.getInfoAsync(uri).catch(() => null);
      if (!info?.exists) continue;
      if (info.isDirectory) {
        if (current.depth < 10) queue.push({ uri, depth: current.depth + 1 });
        continue;
      }
      const name = (await getDisplayName(uri).catch(() => "")).trim();
      const extension = name.split(".").pop()?.toLowerCase();
      if (!name || (extension !== "sf2" && extension !== "sf3")) continue;
      files.push({
        id: uri,
        name,
        path: uri,
        format: extension.toUpperCase() as "SF2" | "SF3",
        sizeBytes: info.size,
      });
    }
  }
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

export async function readLatestSessionBackup(
  directoryUri: string,
  getDisplayName: (uri: string) => Promise<string>
): Promise<unknown | null> {
  const entries = await FileSystem.StorageAccessFramework.readDirectoryAsync(directoryUri);
  const backups: Array<{ uri: string; exportedAt: number }> = [];
  for (const uri of entries) {
    const info = await FileSystem.getInfoAsync(uri).catch(() => null);
    if (!info?.exists || info.isDirectory) continue;
    const name = (await getDisplayName(uri).catch(() => "")).toLowerCase();
    if (!name.includes("tinplayer-session-") || !name.endsWith(".json")) continue;
    try {
      const raw = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.UTF8 });
      const parsed = JSON.parse(raw) as { format?: unknown; version?: unknown; exportedAt?: unknown; state?: unknown };
      if (parsed.format !== "tinplayer-session" || parsed.version !== 1 || !parsed.state || typeof parsed.exportedAt !== "string") continue;
      backups.push({ uri, exportedAt: Date.parse(parsed.exportedAt) || 0 });
    } catch {
      // Ignore unrelated, unreadable, or incomplete JSON files without modifying them.
    }
  }
  const latest = backups.sort((a, b) => b.exportedAt - a.exportedAt)[0];
  if (!latest) return null;
  const raw = await FileSystem.readAsStringAsync(latest.uri, { encoding: FileSystem.EncodingType.UTF8 });
  return (JSON.parse(raw) as { state: unknown }).state;
}

let pendingBackupWrite: Promise<void> = Promise.resolve();

export function saveSessionBackup(directoryUri: string, state: unknown): Promise<void> {
  pendingBackupWrite = pendingBackupWrite
    .catch(() => {})
    .then(async () => {
      let targetUri: string | null = null;
      const previousRoot = await AsyncStorage.getItem(BACKUP_ROOT_KEY);
      if (previousRoot === directoryUri) targetUri = await AsyncStorage.getItem(BACKUP_URI_KEY);
      if (targetUri) {
        try {
          await FileSystem.writeAsStringAsync(
            targetUri,
            JSON.stringify({ format: "tinplayer-session", version: 1, exportedAt: new Date().toISOString(), state }),
            { encoding: FileSystem.EncodingType.UTF8 }
          );
          return;
        } catch {
          targetUri = null;
        }
      }

      // Never take over or truncate a file the user already had in the chosen directory.
      const baseName = `TinPlayer-session-${Date.now()}`;
      const created = await FileSystem.StorageAccessFramework.createFileAsync(directoryUri, baseName, "application/json");
      await FileSystem.writeAsStringAsync(
        created,
        JSON.stringify({ format: "tinplayer-session", version: 1, exportedAt: new Date().toISOString(), state }),
        { encoding: FileSystem.EncodingType.UTF8 }
      );
      await AsyncStorage.multiSet([[BACKUP_ROOT_KEY, directoryUri], [BACKUP_URI_KEY, created]]);
    });
  return pendingBackupWrite;
}
