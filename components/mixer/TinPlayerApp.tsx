import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, BackHandler, Linking, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ChannelStrip } from "@/components/mixer/ChannelStrip";
import { clamp, cloneTrack, createDefaultState, createTrack, MAX_TRACKS, MIN_TRACKS, type MidiLearnControl, type Performance, type Scene, type TinPlayerState, type Track, swapTracks } from "@/lib/tinplayer/model";
import { loadTinPlayerState, saveTinPlayerState } from "@/lib/tinplayer/persistence";
import { playPreviewTestTone } from "@/lib/tinplayer/audioPreview";
import { tinPlayerNative, type AudioDiagnostics, type MidiDeviceInfo, type SoundFontEntry } from "tinplayer-native";
import * as DocumentPicker from "expo-document-picker";
import { routeMidiNote } from "@/lib/tinplayer/midi";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Notifications from "expo-notifications";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getExternalLibraryDirectory, listSoundFontsInDirectory, readLatestSessionBackup, requestExternalLibraryDirectory, saveSessionBackup } from "@/lib/tinplayer/externalLibrary";

const C = { bg: "#0C0D12", panel: "#171923", panel2: "#20232E", line: "#303342", text: "#F7F6FA", muted: "#A8ACBC", violet: "#9A40F2", violet2: "#6D24E6", green: "#25D78A", red: "#E3485B" };
type Page = "Mixer" | "Cenas" | "Performances" | "Biblioteca" | "Configurações";
type ModalKind = "performance" | "song" | "scene" | null;
const PAGES: { name: Page; icon: keyof typeof Ionicons.glyphMap }[] = [
  { name: "Mixer", icon: "grid" }, { name: "Cenas", icon: "albums" }, { name: "Performances", icon: "star" }, { name: "Biblioteca", icon: "folder-open" }, { name: "Configurações", icon: "settings" },
];
const INSTRUMENTS = ["Grand Piano", "Strings Ens.", "Warm Pad", "Electric Bass", "Brass Section", "Drum Kit", "Choir", "Lead Synth", "Sample Player", "Vintage Keys"];
const AUDIO_BUFFER_OPTIONS = [0, 64, 96, 128, 192, 256, 384, 512, 768, 1024];

function IconButton({ icon, label, onPress, active = false, compact = false }: { icon: keyof typeof Ionicons.glyphMap; label?: string; onPress: () => void; active?: boolean; compact?: boolean }) {
  return <Pressable onPress={onPress} style={[styles.iconButton, compact && styles.compactButton, active && styles.activeButton]}><Ionicons name={icon} size={compact ? 17 : 20} color={active ? "white" : C.muted} />{label ? <Text style={[styles.iconLabel, active && { color: "white" }]}>{label}</Text> : null}</Pressable>;
}

export function TinPlayerApp() {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<TinPlayerState>(createDefaultState);
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState<Page>("Mixer");
  const [modalKind, setModalKind] = useState<ModalKind>(null);
  const [inputName, setInputName] = useState("");
  const [libraryFilter, setLibraryFilter] = useState("Todos");
  const [notice, setNotice] = useState("");
  const [notificationAllowed, setNotificationAllowed] = useState(false);
  const [notificationResolved, setNotificationResolved] = useState(false);
  const [notificationPolicyAccess, setNotificationPolicyAccess] = useState(false);
  const [doNotDisturbActive, setDoNotDisturbActive] = useState(false);
  const dndPromptedRef = useRef(false);
  const tapTimesRef = useRef<number[]>([]);
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [soundFonts, setSoundFonts] = useState<SoundFontEntry[]>([]);
  const [soundFontTarget, setSoundFontTarget] = useState<number | null>(null);
  const [soundFontModal, setSoundFontModal] = useState(false);
  const receivedSoundFontUris = useRef(new Set<string>());
  const [activeMidiTracks, setActiveMidiTracks] = useState<string[]>([]);
  const assignedSoundFonts = useRef<Record<string, string | null>>({});
  const [engineStatus, setEngineStatus] = useState("não iniciado");
  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>([]);
  const [connectedMidiIds, setConnectedMidiIds] = useState<number[]>([]);
  const [connectingMidiIds, setConnectingMidiIds] = useState<number[]>([]);
  const connectedMidiIdsRef = useRef(new Set<number>());
  const connectingMidiIdsRef = useRef(new Set<number>());
  const autoConnectBlockedRef = useRef(new Set<number>());
  const [midiCount, setMidiCount] = useState(0);
  const [midiDispatchDelayMs, setMidiDispatchDelayMs] = useState<number | null>(null);
  const [audioBufferFrames, setAudioBufferFrames] = useState(0);
  const [audioDiagnostics, setAudioDiagnostics] = useState<AudioDiagnostics | null>(null);
  const [externalLibraryDirectory, setExternalLibraryDirectory] = useState<string | null>(null);
  const [scanningMidi, setScanningMidi] = useState(false);
  const [midiLearn, setMidiLearn] = useState<{ trackId: string; control: MidiLearnControl } | null>(null);
  const [libraryTarget, setLibraryTarget] = useState(0);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [editingPerformanceId, setEditingPerformanceId] = useState<string | null>(null);
  const libraryPromptedRef = useRef(false);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      Alert.alert("Sair do TinPlayer?", "Deseja encerrar o aplicativo?", [
        { text: "Não", style: "cancel", onPress: () => setPage("Mixer") },
        { text: "Sim, sair", style: "destructive", onPress: () => {
          tinPlayerNative.setDoNotDisturbEnabled(false);
          tinPlayerNative.stopAudio();
          void Promise.all([
            Notifications.cancelAllScheduledNotificationsAsync(),
            Notifications.dismissAllNotificationsAsync(),
          ]).catch(() => {}).finally(() => BackHandler.exitApp());
        } },
      ]);
      return true;
    });
    return () => subscription.remove();
  }, []);
  const compactStrip = landscape
    ? Math.min(180, Math.max(156, (width - 160) / 8))
    : width >= 1300 ? Math.max(124, Math.min(158, (width - 110) / 10)) : 145;
  const perf = useMemo(() => state.performances.find(p => p.id === state.activePerformanceId) ?? state.performances[0], [state]);
  const song = useMemo(() => perf?.songs.find(s => s.id === state.activeSongId) ?? perf?.songs[0], [perf, state.activeSongId]);
  const scene = useMemo(() => song?.scenes.find(s => s.id === state.activeSceneId) ?? song?.scenes[0], [song, state.activeSceneId]);

  const scanMidi = useCallback(async (announce = true) => {
    if (!tinPlayerNative.isAvailable) {
      if (announce) setNotice(Platform.OS === "web" ? "MIDI físico exige o APK Android próprio do TinPlayer" : "O módulo MIDI requer o APK próprio do TinPlayer");
      return;
    }
    setScanningMidi(true);
    try {
      const devices = await tinPlayerNative.scanMidiDevices();
      const liveIds = new Set(devices.map(device => device.id));
      for (const id of connectedMidiIdsRef.current) if (!liveIds.has(id)) connectedMidiIdsRef.current.delete(id);
      for (const id of autoConnectBlockedRef.current) if (!liveIds.has(id)) autoConnectBlockedRef.current.delete(id);
      setConnectedMidiIds([...connectedMidiIdsRef.current]);
      setMidiDevices(devices);
      if (announce) setNotice(devices.length ? `${devices.length} controlador(es) MIDI encontrado(s)` : "Nenhum controlador MIDI encontrado; conecte-o via USB");
    } catch {
      if (announce) setNotice("Falha ao consultar dispositivos MIDI Android");
    } finally {
      setScanningMidi(false);
    }
  }, []);

  const connectMidi = useCallback(async (device: MidiDeviceInfo, automatic = false) => {
    if (!automatic) autoConnectBlockedRef.current.delete(device.id);
    if (connectedMidiIdsRef.current.has(device.id) || connectingMidiIdsRef.current.has(device.id)) return;
    if (device.outputPorts < 1) {
      if (!automatic) setNotice("O dispositivo não anuncia porta MIDI de saída para o app");
      return;
    }
    connectingMidiIdsRef.current.add(device.id);
    setConnectingMidiIds([...connectingMidiIdsRef.current]);
    try {
      const audioStarted = await tinPlayerNative.startAudio();
      if (!audioStarted) {
        if (!automatic) setNotice("Não foi possível iniciar áudio; dispositivo MIDI não conectado");
        return;
      }
      const connected = await tinPlayerNative.connectMidiOutputPort(device.id, 0);
      if (connected) {
        connectedMidiIdsRef.current.add(device.id);
        setConnectedMidiIds([...connectedMidiIdsRef.current]);
        setEngineStatus("AudioTrack ativo · MIDI conectado");
        if (!automatic) setNotice(`Controlador MIDI conectado: ${device.name}`);
      } else if (!automatic) setNotice(`Não foi possível abrir a porta de ${device.name}`);
    } catch {
      if (!automatic) setNotice(`Erro ao conectar ${device.name}`);
    } finally {
      connectingMidiIdsRef.current.delete(device.id);
      setConnectingMidiIds([...connectingMidiIdsRef.current]);
    }
  }, []);

  const disconnectMidi = useCallback((deviceId: number) => {
    autoConnectBlockedRef.current.add(deviceId);
    tinPlayerNative.disconnectMidi(deviceId);
    connectedMidiIdsRef.current.delete(deviceId);
    setConnectedMidiIds([...connectedMidiIdsRef.current]);
    setNotice("Controlador MIDI desconectado");
  }, []);

  const requestNotificationPolicyAccess = useCallback(async () => {
    if (Platform.OS !== "android" || !tinPlayerNative.isAvailable) return;
    try {
      if (tinPlayerNative.hasNotificationPolicyAccess()) {
        setNotificationPolicyAccess(true);
        const activated = tinPlayerNative.setDoNotDisturbEnabled(!doNotDisturbActive);
        setDoNotDisturbActive(!doNotDisturbActive && activated);
        if (doNotDisturbActive) setNotice("Silenciamento desativado; filtro de notificações anterior restaurado");
        else if (activated) setNotice("Não Perturbe ativado enquanto o TinPlayer estiver aberto");
        return;
      }
      await tinPlayerNative.openNotificationPolicySettings();
      setNotice("Ative o acesso do TinPlayer em Não Perturbe e volte ao app");
    } catch {
      setNotice("Não foi possível abrir as configurações de Não Perturbe do Android");
    }
  }, [doNotDisturbActive]);

  useEffect(() => { void activateKeepAwakeAsync("tinplayer-live").catch(() => {}); return () => { void deactivateKeepAwake("tinplayer-live"); }; }, []);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    let alive = true;
    let notificationId: string | null = null;
    let initialCleanupDone = false;
    const ensureNotification = async () => {
      try {
        if (!initialCleanupDone) {
          initialCleanupDone = true;
          // Limpa notificações antigas que possam ter sobrevivido a um encerramento forçado.
          await Notifications.cancelAllScheduledNotificationsAsync();
          await Notifications.dismissAllNotificationsAsync();
        }
        await Notifications.setNotificationChannelAsync("tinplayer-live", { name: "TinPlayer em uso", importance: Notifications.AndroidImportance.LOW, vibrationPattern: [], enableVibrate: false, enableLights: false, showBadge: false });
        let permission = await Notifications.getPermissionsAsync();
        if (!permission.granted && permission.status === "undetermined") permission = await Notifications.requestPermissionsAsync();
        if (!alive) return;
        setNotificationAllowed(permission.granted);
        setNotificationResolved(true);
        if (!permission.granted) return;
        if (!notificationId) notificationId = await Notifications.scheduleNotificationAsync({ content: { title: "TinPlayer ativo", body: "Mixer pronto para uso ao vivo", sticky: true, priority: Notifications.AndroidNotificationPriority.LOW, data: { source: "tinplayer-live" } }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, channelId: "tinplayer-live" } });
      } catch { setNotificationResolved(true); /* Permissão de notificações pode estar desativada pelo usuário. */ }
    };
    void ensureNotification();
    const subscription = AppState.addEventListener("change", next => {
      if (next === "active") { void ensureNotification(); return; }
      // O app deixa a sessão de palco ao sair do primeiro plano: restaura o filtro do sistema.
      if (next === "background" || next === "inactive") {
        const staleId = notificationId;
        notificationId = null;
        if (staleId) {
          void Notifications.cancelScheduledNotificationAsync(staleId).catch(() => {});
          void Notifications.dismissNotificationAsync(staleId).catch(() => {});
        }
        void Notifications.dismissAllNotificationsAsync().catch(() => {});
        if (tinPlayerNative.isAvailable) {
          tinPlayerNative.setDoNotDisturbEnabled(false);
          setDoNotDisturbActive(false);
        }
      }
    });
    return () => {
      alive = false;
      subscription.remove();
      const staleId = notificationId;
      if (staleId) {
        void Notifications.cancelScheduledNotificationAsync(staleId).catch(() => {});
        void Notifications.dismissNotificationAsync(staleId).catch(() => {});
      }
      void Notifications.dismissAllNotificationsAsync().catch(() => {});
      if (tinPlayerNative.isAvailable) tinPlayerNative.setDoNotDisturbEnabled(false);
    };
  }, []);
  useEffect(() => {
    if (Platform.OS !== "android" || !tinPlayerNative.isAvailable || !notificationResolved) return;
    let alive = true;
    const syncDnd = () => {
      const granted = tinPlayerNative.hasNotificationPolicyAccess();
      if (!alive) return;
      setNotificationPolicyAccess(granted);
      if (granted) {
        const active = tinPlayerNative.setDoNotDisturbEnabled(true);
        setDoNotDisturbActive(active);
        return;
      }
      setDoNotDisturbActive(false);
      if (dndPromptedRef.current) return;
      dndPromptedRef.current = true;
      Alert.alert("Silenciar notificações", "Para evitar interrupções enquanto o TinPlayer está aberto, o Android exige autorização especial de Não Perturbe. A autorização pode ser revogada nas Configurações do sistema.", [
        { text: "Agora não", style: "cancel" },
        { text: "Abrir configurações", onPress: () => { void requestNotificationPolicyAccess(); } },
      ]);
    };
    syncDnd();
    const subscription = AppState.addEventListener("change", next => { if (next === "active") syncDnd(); });
    return () => { alive = false; subscription.remove(); };
  }, [notificationResolved]);
  useEffect(() => {
    let alive = true;
    Promise.all([loadTinPlayerState(), getExternalLibraryDirectory()]).then(([saved, directory]) => {
      if (!alive) return;
      setState(saved);
      setExternalLibraryDirectory(directory);
      setReady(true);
    });
    return () => { alive = false; };
  }, []);
  useEffect(() => { if (ready) saveTinPlayerState(state).catch(() => setNotice("Falha ao salvar sessão local")); }, [state, ready]);
  useEffect(() => {
    if (!ready || Platform.OS !== "android" || !externalLibraryDirectory) return;
    const timer = setTimeout(() => {
      void saveSessionBackup(externalLibraryDirectory, state).catch(() => setNotice("Não foi possível salvar o backup no diretório escolhido; a sessão continua no armazenamento do app"));
    }, 800);
    return () => clearTimeout(timer);
  }, [ready, externalLibraryDirectory, state]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), 2500); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => {
    if (!ready || Platform.OS !== "android" || !tinPlayerNative.isAvailable) return;
    setAudioBufferFrames(tinPlayerNative.getAudioBufferPreference());
    tinPlayerNative.getAudioDiagnostics().then(result => { if (result) setAudioDiagnostics(result); }).catch(() => {});
  }, [ready]);
  useEffect(() => {
    const subscription = tinPlayerNative.addMidiMessageListener(message => {
      setMidiCount(n => n + 1);
      setMidiDispatchDelayMs(message.dispatchDelayMs >= 0 ? message.dispatchDelayMs : null);
      const isCc = message.command === 0xB0;
      const isProgram = message.command === 0xC0;
      if (midiLearn && (isCc || (isProgram && midiLearn.control === "scene"))) {
        const kind: "cc" | "program" = isProgram ? "program" : "cc";
        const key = `${midiLearn.trackId}:${midiLearn.control}`;
        setState(current => {
          const midiMappings = { ...current.midiMappings, [key]: { cc: message.data1, channel: message.channel + 1, trackId: midiLearn.trackId, control: midiLearn.control, kind } };
          if (midiLearn.control === "masterVolume") return { ...current, midiMappings, midiMasterVolumeCc: null };
          return { ...current, midiMappings };
        });
        setMidiLearn(null); setNotice(`MIDI Learn salvo: ${isProgram ? "Program Change" : "CC"} ${message.data1}`); return;
      }
      const triggerScene = (sceneId: string) => {
        for (const performance of state.performances) for (const song of performance.songs) {
          const target = song.scenes.find(item => item.id === sceneId);
          if (target) {
            setState(current => ({ ...current, activePerformanceId: performance.id, activeSongId: song.id, activeSceneId: target.id, tracks: target.tracks.map(cloneTrack), bpm: target.bpm, masterVolume: target.masterVolume, isPlaying: false }));
            setPage("Mixer"); return;
          }
        }
      };
      if (isCc) {
        const matches = Object.values(state.midiMappings).filter(m => (m.kind ?? "cc") === "cc" && m.cc === message.data1 && (m.channel === message.channel + 1 || m.channel === 0));
        const value = Math.round(message.data2 * 100 / 127);
        for (const mapping of matches) {
          if (mapping.control === "scene") { if (message.data2 >= 64) triggerScene(mapping.trackId); continue; }
          if (mapping.control === "masterVolume") { setState(current => current.masterVolume === value ? current : { ...current, masterVolume: value }); continue; }
          setState(current => ({ ...current, tracks: current.tracks.map(track => {
            if (track.id !== mapping.trackId) return track;
            if (mapping.control === "volume") return { ...track, volume: value };
            if (mapping.control === "pan") return { ...track, pan: Math.round(message.data2 * 200 / 127) - 100 };
            if (mapping.control === "reverb" || mapping.control === "delay") return { ...track, fx: { ...track.fx, [mapping.control]: { ...track.fx[mapping.control], amount: value } } };
            if (mapping.control === "solo") return { ...track, solo: message.data2 >= 64 };
            if (mapping.control === "mute") return { ...track, muted: message.data2 >= 64 };
            return track;
          }) }));
        }
        const hasMasterMapping = matches.some(m => m.control === "masterVolume");
        if (!hasMasterMapping && state.midiMasterVolumeCc !== null && message.data1 === state.midiMasterVolumeCc) setState(current => ({ ...current, masterVolume: value }));
      }
      if (isProgram) {
        const mapping = Object.values(state.midiMappings).find(m => m.control === "scene" && m.kind === "program" && m.cc === message.data1 && (m.channel === message.channel + 1 || m.channel === 0));
        if (mapping) triggerScene(mapping.trackId);
      }
      if (message.command !== 0x90 || message.data2 === 0) return;
      const hits = state.tracks.filter(track => routeMidiNote(track, message.channel, message.data1, message.deviceKey) !== null).map(track => track.id);
      if (!hits.length) return;
      setActiveMidiTracks(hits);
      setTimeout(() => setActiveMidiTracks(current => current.filter(id => !hits.includes(id))), 180);
    });
    return () => subscription.remove();
  }, [state.tracks, state.midiMasterVolumeCc, state.midiMappings, midiLearn]);
  const refreshSoundFontLibrary = useCallback(async (directory = externalLibraryDirectory) => {
    const internalEntries = await tinPlayerNative.listSoundFonts();
    const externalEntries = directory
      ? await listSoundFontsInDirectory(directory, uri => tinPlayerNative.getDocumentDisplayName(uri))
      : [];
    const externalNames = new Set(externalEntries.map(entry => entry.name.toLowerCase()));
    setSoundFonts([...externalEntries, ...internalEntries.filter(entry => !externalNames.has(entry.name.toLowerCase()))]);
  }, [externalLibraryDirectory]);
  useEffect(() => {
    if (!ready || Platform.OS === "web" || !tinPlayerNative.isAvailable) return;
    void refreshSoundFontLibrary().catch(() => setNotice("Não foi possível abrir a biblioteca SoundFont; confirme o acesso à pasta escolhida"));
  }, [ready, refreshSoundFontLibrary]);
  const chooseExternalLibraryDirectory = useCallback(async () => {
    try {
      const directory = await requestExternalLibraryDirectory();
      if (!directory) { setNotice("A pasta não foi autorizada; a biblioteca privada do app continua disponível"); return; }
      setExternalLibraryDirectory(directory);
      await refreshSoundFontLibrary(directory);
      setNotice("Pasta selecionada. SF2/SF3 encontrados nela e nas subpastas aparecem na biblioteca; cenas e performances serão salvas como backup.");
    } catch {
      setNotice("Não foi possível acessar a pasta selecionada. Escolha uma pasta comum ou outro volume SD.");
    }
  }, [refreshSoundFontLibrary]);
  const restoreExternalSession = useCallback(async () => {
    if (!externalLibraryDirectory) return;
    try {
      const restored = await readLatestSessionBackup(externalLibraryDirectory, uri => tinPlayerNative.getDocumentDisplayName(uri));
      if (!restored || typeof restored !== "object" || !Array.isArray((restored as TinPlayerState).performances)) {
        setNotice("Não há backup TinPlayer válido nessa pasta");
        return;
      }
      Alert.alert("Restaurar backup?", "A sessão atual será substituída pela cópia mais recente encontrada na pasta selecionada.", [
        { text: "Cancelar", style: "cancel" },
        { text: "Restaurar", style: "destructive", onPress: () => { setState(restored as TinPlayerState); setNotice("Backup da sessão restaurado"); } },
      ]);
    } catch {
      setNotice("Não foi possível ler backups da pasta autorizada");
    }
  }, [externalLibraryDirectory]);
  useEffect(() => {
    if (!ready || Platform.OS !== "android" || externalLibraryDirectory || libraryPromptedRef.current) return;
    libraryPromptedRef.current = true;
    Alert.alert(
      "Escolher pasta do TinPlayer",
      "Você pode escolher uma pasta de memória interna ou cartão SD para a biblioteca de SoundFonts e para backups de cenas e performances. O Android limita o acesso à árvore que você selecionar.",
      [
        { text: "Depois", style: "cancel" },
        { text: "Escolher pasta", onPress: () => { void chooseExternalLibraryDirectory(); } },
      ]
    );
  }, [ready, externalLibraryDirectory, chooseExternalLibraryDirectory]);
  const importReceivedSoundFont = useCallback(async (uri: string) => {
    if (Platform.OS !== "android" || !tinPlayerNative.isAvailable || !/^(content|file):\/\//i.test(uri) || receivedSoundFontUris.current.has(uri)) return;
    receivedSoundFontUris.current.add(uri);
    try {
      const loaded = externalLibraryDirectory
        ? await tinPlayerNative.importSoundFontToDirectory(uri, externalLibraryDirectory)
        : await tinPlayerNative.importSoundFont(uri);
      await refreshSoundFontLibrary();
      setNotice(loaded.persistentUri ? `${loaded.name} foi salvo na pasta do TinPlayer e preparado para uso` : `${loaded.name} foi copiado para o armazenamento privado do TinPlayer`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível importar o SoundFont recebido");
    }
  }, [externalLibraryDirectory, refreshSoundFontLibrary]);
  useEffect(() => {
    if (!ready || Platform.OS !== "android") return;
    let active = true;
    const accept = (uri: string) => { if (active) void importReceivedSoundFont(uri); };
    const initialSharedUri = tinPlayerNative.getInitialSharedFileUri();
    if (initialSharedUri) accept(initialSharedUri);
    void Linking.getInitialURL().then(uri => { if (uri && /^(content|file):\/\//i.test(uri)) accept(uri); }).catch(() => {});
    const subscription = Linking.addEventListener("url", event => accept(event.url));
    const sharedSubscription = tinPlayerNative.addSharedFileReceivedListener(accept);
    return () => { active = false; subscription.remove(); sharedSubscription.remove(); };
  }, [ready, importReceivedSoundFont]);
  useEffect(() => {
    if (!ready || Platform.OS === "web") return;
    state.tracks.forEach((track, index) => {
      const selectedDevice = track.midiDeviceKey === null ? null : midiDevices.find(device => device.key === track.midiDeviceKey);
      const deviceId = track.midiDeviceKey === null ? -1 : selectedDevice?.id ?? -2;
      tinPlayerNative.configureTrackMidi(index, track.midiEnabled, track.midiChannel, track.octaveShift, track.midiLowNote, track.midiHighNote, track.pitchBendRange, deviceId);
    });
    // The current FluidSynth bridge has global effects; do not flatten independent track settings into a misleading average.
    tinPlayerNative.configureEffects(0, 0);
  }, [ready, state.tracks, midiDevices]);
  useEffect(() => {
    if (!ready || Platform.OS === "web" || !tinPlayerNative.isAvailable) return;
    tinPlayerNative.setMasterVolume(state.masterVolume);
    tinPlayerNative.setMasterVolumeMidiCc(state.midiMasterVolumeCc ?? -1);
  }, [ready, state.masterVolume, state.midiMasterVolumeCc]);
  useEffect(() => {
    if (!ready || Platform.OS === "web" || !tinPlayerNative.isAvailable) return;
    void scanMidi(false);
    const devicesSub = tinPlayerNative.addMidiDevicesChangedListener(() => { void scanMidi(false); });
    const appStateSub = AppState.addEventListener("change", next => { if (next === "active") void scanMidi(false); });
    return () => { devicesSub.remove(); appStateSub.remove(); };
  }, [ready, scanMidi]);
  useEffect(() => {
    if (!ready || Platform.OS === "web" || !tinPlayerNative.isAvailable) return;
    midiDevices.filter(device => device.outputPorts > 0 && !autoConnectBlockedRef.current.has(device.id)).forEach(device => { void connectMidi(device, true); });
  }, [ready, midiDevices, connectMidi]);
  useEffect(() => {
    if (!ready || Platform.OS === "web" || !tinPlayerNative.isAvailable) return;
    state.tracks.forEach((track, index) => {
      if (!track.soundFontPath || assignedSoundFonts.current[track.id] === track.soundFontPath) return;
      assignedSoundFonts.current[track.id] = track.soundFontPath;
      tinPlayerNative.assignSoundFont(index, track.soundFontPath).then(ok => {
        if (!ok) setNotice(`Falha ao atribuir SoundFont à ${track.name}`);
      }).catch(() => setNotice(`Falha ao atribuir SoundFont à ${track.name}`));
    });
  }, [ready, state.tracks]);

  const importSoundFont = async () => {
    if (Platform.OS === "web" || !tinPlayerNative.isAvailable) { setNotice("A importação SF2/SF3 exige o APK Android próprio do TinPlayer"); return; }
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const loaded = externalLibraryDirectory
        ? await tinPlayerNative.importSoundFontToDirectory(asset.uri, externalLibraryDirectory)
        : await tinPlayerNative.importSoundFont(asset.uri);
      await refreshSoundFontLibrary();
      const selectedPath = loaded.persistentUri ?? loaded.path;
      if (soundFontTarget !== null) {
        const ok = await tinPlayerNative.assignSoundFont(soundFontTarget, selectedPath);
        if (!ok) throw new Error("O arquivo foi importado, mas não pôde ser atribuído à pista");
        const track = state.tracks[soundFontTarget];
        if (track) updateTrack(track.id, { soundFontId: loaded.id, soundFontName: loaded.name, soundFontPath: selectedPath });
        setSoundFontModal(false);
        setNotice(`${loaded.name} atribuído à Pista ${soundFontTarget + 1}${loaded.persistentUri ? " e salvo na pasta escolhida" : " (armazenamento privado)"}`);
      } else setNotice(`SoundFont importado para a biblioteca: ${loaded.name}${loaded.persistentUri ? " · pasta selecionada" : " · armazenamento privado"}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Falha ao carregar SoundFont");
    }
  };

  const playTestTone = async () => {
    if (Platform.OS === "web") {
      const played = await playPreviewTestTone();
      setEngineStatus(played ? "tom de teste no Preview web" : "áudio web indisponível");
      setNotice(played ? "Tom de teste tocado no Preview (Web Audio; não é o motor Android)" : "O navegador não liberou áudio de teste");
      return;
    }
    if (!tinPlayerNative.isAvailable) {
      setEngineStatus("requer APK próprio");
      setNotice("Instale o APK de desenvolvimento: Expo Go não inclui o módulo nativo TinPlayer");
      return;
    }
    const started = await tinPlayerNative.startAudio();
    if (!started) { setEngineStatus("falha ao iniciar"); setNotice("Não foi possível iniciar a saída de áudio Android"); return; }
    tinPlayerNative.playTestTone();
    setEngineStatus("AudioTrack experimental ativo");
    setNotice("Tom de teste iniciado; medindo buffer e rota de saída");
    setTimeout(() => { void tinPlayerNative.getAudioDiagnostics().then(result => { if (result) setAudioDiagnostics(result); }).catch(() => {}); }, 250);
  };

  const selectAudioBuffer = (frames: number) => {
    if (!tinPlayerNative.configureAudioBuffer(frames)) { setNotice("Não foi possível configurar o buffer de áudio"); return; }
    setAudioBufferFrames(frames);
    setAudioDiagnostics(null);
    setEngineStatus(`Buffer ${frames === 0 ? "automático" : `${frames} frames`} configurado`);
    setNotice("Buffer salvo. Toque TESTAR para iniciar e conferir o valor efetivo.");
  };

  const openSoundFontLibrary = async (trackIndex: number) => {
    setSoundFontTarget(trackIndex);
    if (Platform.OS === "web" || !tinPlayerNative.isAvailable) { setSoundFontModal(true); return; }
    try { await refreshSoundFontLibrary(); setSoundFontModal(true); }
    catch { setNotice("Não foi possível listar a biblioteca SoundFont"); }
  };

  const assignSoundFontEntry = async (entry: SoundFontEntry) => {
    if (soundFontTarget === null || Platform.OS === "web") return;
    const ok = await tinPlayerNative.assignSoundFont(soundFontTarget, entry.path);
    if (!ok) { setNotice(`Não foi possível atribuir ${entry.name}`); return; }
    const track = state.tracks[soundFontTarget];
    if (track) updateTrack(track.id, { soundFontId: entry.id, soundFontName: entry.name, soundFontPath: entry.path });
    setSoundFontModal(false);
    setNotice(`${entry.name} atribuído à Pista ${soundFontTarget + 1}`);
  };

  const previewMidiNote = async (track: Track) => {
    const note = routeMidiNote(track, track.midiChannel - 1, 60);
    if (note === null) { setNotice("A configuração desta pista filtra a nota de teste"); return; }
    setActiveMidiTracks([track.id]);
    setTimeout(() => setActiveMidiTracks(current => current.filter(id => id !== track.id)), 180);
    const frequency = 261.63 * 2 ** ((note - 60) / 12);
    if (Platform.OS === "web") {
      const played = await playPreviewTestTone(frequency, 300);
      setNotice(played ? `Simulação Web: canal ${track.midiChannel}, nota ${note} · Web Audio, sem SF2/MIDI físico` : "O navegador não liberou o áudio da prévia");
    } else {
      const started = await tinPlayerNative.startAudio();
      if (started) { tinPlayerNative.playTestTone(note, 300); setNotice(`Nota de teste enviada à pista ${track.name}`); }
      else setNotice("Não foi possível iniciar o motor de áudio");
    }
  };

  const patch = (partial: Partial<TinPlayerState>) => setState(current => ({ ...current, ...partial }));
  const playMetronomeTick = useCallback(() => {
    if (Platform.OS === "web") {
      void playPreviewTestTone(1320, 45);
      return;
    }
    tinPlayerNative.playTestTone(96, 55);
  }, []);
  useEffect(() => {
    if (!state.isPlaying) return;
    const beatInterval = 60_000 / Math.max(40, Math.min(240, state.bpm));
    const timer = setInterval(playMetronomeTick, beatInterval);
    return () => clearInterval(timer);
  }, [state.isPlaying, state.bpm, playMetronomeTick]);
  const toggleMetronome = async () => {
    if (state.isPlaying) {
      patch({ isPlaying: false });
      return;
    }
    if (Platform.OS !== "web") {
      if (!tinPlayerNative.isAvailable) {
        setNotice("O metrônomo requer o APK próprio do TinPlayer");
        return;
      }
      const started = await tinPlayerNative.startAudio();
      if (!started) {
        setNotice("Não foi possível iniciar o metrônomo Android");
        return;
      }
    }
    playMetronomeTick();
    patch({ isPlaying: true });
  };
  const tapTempo = () => {
    const now = Date.now();
    const taps = [...tapTimesRef.current.filter(time => now - time <= 2500), now].slice(-5);
    tapTimesRef.current = taps;
    if (taps.length < 2) return;
    const elapsed = taps.slice(1).reduce((total, time, index) => total + time - taps[index], 0);
    const averageInterval = elapsed / (taps.length - 1);
    patch({ bpm: Math.max(40, Math.min(240, Math.round(60_000 / averageInterval))) });
  };
  const addTrack = () => {
    if (state.tracks.length >= MAX_TRACKS) { setNotice(`Limite de ${MAX_TRACKS} pistas atingido`); return; }
    setState(current => current.tracks.length >= MAX_TRACKS ? current : { ...current, tracks: [...current.tracks, createTrack(current.tracks)] });
  };
  const removeTrack = (track: Track) => {
    if (state.tracks.length <= MIN_TRACKS) { setNotice(`O mixer precisa manter ao menos ${MIN_TRACKS} pista`); return; }
    const confirmRemoval = () => setState(current => current.tracks.length <= MIN_TRACKS ? current : { ...current, tracks: current.tracks.filter(item => item.id !== track.id) });
    if (Platform.OS === "web") {
      if (window.confirm(`Excluir ${track.name}? A alteração será mantida ao salvar esta cena.`)) confirmRemoval();
    } else {
      Alert.alert("Excluir pista", `Remover ${track.name} desta cena?`, [{ text: "Cancelar", style: "cancel" }, { text: "Excluir", style: "destructive", onPress: confirmRemoval }]);
    }
  };
  const updateTrack = (id: string, changes: Partial<Track>) => setState(current => ({ ...current, tracks: current.tracks.map(t => t.id === id ? { ...t, ...changes } : t) }));
  const setScene = (next: Scene) => setState(current => ({ ...current, activeSceneId: next.id, tracks: next.tracks.map(cloneTrack), bpm: next.bpm, masterVolume: next.masterVolume, isPlaying: false }));
  const removeScene = (item: Scene) => {
    if (!perf || !song) return;
    if (song.scenes.length <= 1) { setNotice("Mantenha ao menos uma cena nesta música"); return; }
    const remove = () => {
      const wasActive = perf.id === state.activePerformanceId && song.id === state.activeSongId && item.id === state.activeSceneId;
      const remaining = song.scenes.filter(candidate => candidate.id !== item.id);
      const nextIndex = Math.min(song.scenes.findIndex(candidate => candidate.id === item.id), remaining.length - 1);
      const next = remaining[nextIndex];
      setState(current => ({
        ...current,
        performances: current.performances.map(performance => performance.id !== perf.id ? performance : { ...performance, songs: performance.songs.map(currentSong => currentSong.id !== song.id ? currentSong : { ...currentSong, scenes: remaining }) }),
        ...(wasActive ? { activeSceneId: next.id, tracks: next.tracks.map(cloneTrack), bpm: next.bpm, masterVolume: next.masterVolume, isPlaying: false } : {}),
        midiMappings: Object.fromEntries(Object.entries(current.midiMappings).filter(([, mapping]) => !(mapping.control === "scene" && mapping.trackId === item.id))),
      }));
      if (midiLearn?.trackId === item.id) setMidiLearn(null);
      setNotice(wasActive ? `Cena excluída; ativa agora: ${next.name}` : "Cena excluída");
    };
    const prompt = `Excluir a cena “${item.name}” da música “${song.name}”? Essa ação não pode ser desfeita.`;
    if (Platform.OS === "web") { if (window.confirm(prompt)) remove(); }
    else Alert.alert("Excluir cena", prompt, [{ text: "Cancelar", style: "cancel" }, { text: "Excluir", style: "destructive", onPress: remove }]);
  };
  const saveCurrentScene = () => {
    if (!perf || !song || !scene) return;
    const updatedScene = { ...scene, bpm: state.bpm, tracks: state.tracks.map(cloneTrack), masterVolume: state.masterVolume };
    patch({ performances: state.performances.map(p => p.id !== perf.id ? p : { ...p, songs: p.songs.map(s => s.id !== song.id ? s : { ...s, scenes: s.scenes.map(sc => sc.id === scene.id ? updatedScene : sc) }) }) });
    setNotice("Cena salva");
  };
  const cycleScene = (direction: number) => {
    if (!song?.scenes.length) return;
    const at = Math.max(0, song.scenes.findIndex(s => s.id === state.activeSceneId));
    const next = song.scenes[(at + direction + song.scenes.length) % song.scenes.length];
    setScene(next);
  };
  const openCreate = (kind: ModalKind) => { setInputName(""); setEditingSceneId(null); setEditingPerformanceId(null); setModalKind(kind); };
  const openRenamePerformance = (item: Performance) => { setInputName(item.name); setEditingPerformanceId(item.id); setModalKind("performance"); };
  const removePerformance = (item: Performance) => {
    if (state.performances.length <= 1) { setNotice("Mantenha ao menos uma performance no TinPlayer"); return; }
    const remove = () => setState(current => {
      const performances = current.performances.filter(candidate => candidate.id !== item.id);
      if (item.id !== current.activePerformanceId) return { ...current, performances };
      const next = performances[0]; const nextSong = next.songs[0]; const nextScene = nextSong?.scenes[0];
      return { ...current, performances, activePerformanceId: next.id, activeSongId: nextSong?.id ?? "", activeSceneId: nextScene?.id ?? "", tracks: nextScene?.tracks.map(cloneTrack) ?? current.tracks, bpm: nextScene?.bpm ?? current.bpm, masterVolume: nextScene?.masterVolume ?? current.masterVolume, isPlaying: false };
    });
    const prompt = `Excluir a performance “${item.name}” e todas as suas músicas e cenas? Essa ação não pode ser desfeita.`;
    if (Platform.OS === "web") { if (window.confirm(prompt)) remove(); }
    else Alert.alert("Excluir performance", prompt, [{ text: "Cancelar", style: "cancel" }, { text: "Excluir", style: "destructive", onPress: remove }]);
  };
  const removeSong = () => {
    if (!perf || !song) return;
    if (perf.songs.length <= 1) { setNotice("Mantenha ao menos uma música nesta performance"); return; }
    const remaining = perf.songs.filter(item => item.id !== song.id);
    const nextSong = remaining[Math.min(perf.songs.findIndex(item => item.id === song.id), remaining.length - 1)];
    const nextScene = nextSong.scenes[0];
    const sceneIds = new Set(song.scenes.map(item => item.id));
    const remove = () => {
      setState(current => ({ ...current,
        performances: current.performances.map(item => item.id !== perf.id ? item : { ...item, songs: remaining }),
        activeSongId: nextSong.id, activeSceneId: nextScene.id,
        tracks: nextScene.tracks.map(cloneTrack),
        bpm: nextScene.bpm, masterVolume: nextScene.masterVolume, isPlaying: false,
        midiMappings: Object.fromEntries(Object.entries(current.midiMappings).filter(([, mapping]) => !(mapping.control === "scene" && sceneIds.has(mapping.trackId)))),
      }));
      if (midiLearn && sceneIds.has(midiLearn.trackId)) setMidiLearn(null);
      setNotice(`Música excluída; ativa agora: ${nextSong.name}`);
    };
    const prompt = `Excluir a música “${song.name}” e todas as suas cenas? Essa ação não pode ser desfeita.`;
    if (Platform.OS === "web") { if (window.confirm(prompt)) remove(); }
    else Alert.alert("Excluir música", prompt, [{ text: "Cancelar", style: "cancel" }, { text: "Excluir", style: "destructive", onPress: remove }]);
  };
  const createItem = () => {
    const name = inputName.trim(); if (!name) { setNotice("Digite um nome para a performance"); return; }
    if (editingPerformanceId && modalKind === "performance") { patch({ performances: state.performances.map(item => item.id === editingPerformanceId ? { ...item, name } : item) }); setEditingPerformanceId(null); setModalKind(null); setNotice("Performance renomeada"); return; }
    if (editingSceneId && modalKind === "scene" && perf && song) { patch({ performances: state.performances.map(p => p.id !== perf.id ? p : { ...p, songs: p.songs.map(s => s.id !== song.id ? s : { ...s, scenes: s.scenes.map(sc => sc.id === editingSceneId ? { ...sc, name } : sc) }) }) }); setEditingSceneId(null); setModalKind(null); return; }
    if (modalKind === "performance") {
      const id = `perf-${Date.now()}`; const songId = `song-${Date.now()}`; const sceneId = `scene-${Date.now()}`;
      const fresh: Performance = { id, name, songs: [{ id: songId, name: "Música 01", scenes: [{ id: sceneId, name: "Cena 1", bpm: state.bpm, tracks: state.tracks, masterVolume: state.masterVolume }] }] };
      setState(current => ({ ...current, performances: [...current.performances, fresh], activePerformanceId: id, activeSongId: songId, activeSceneId: sceneId })); setPage("Mixer");
    } else if (modalKind === "song" && perf) {
      const id = `song-${Date.now()}`; const sceneId = `scene-${Date.now()}`;
      const fresh = { id, name, scenes: [{ id: sceneId, name: "Cena 1", bpm: state.bpm, tracks: state.tracks, masterVolume: state.masterVolume }] };
      setState(current => ({ ...current, performances: current.performances.map(p => p.id === perf.id ? { ...p, songs: [...p.songs, fresh] } : p), activeSongId: id, activeSceneId: sceneId }));
    } else if (modalKind === "scene" && perf && song) {
      const id = `scene-${Date.now()}`; const fresh: Scene = { id, name, bpm: state.bpm, tracks: state.tracks.map(cloneTrack), masterVolume: state.masterVolume };
      setState(current => ({ ...current, performances: current.performances.map(p => p.id !== perf.id ? p : { ...p, songs: p.songs.map(s => s.id === song.id ? { ...s, scenes: [...s.scenes, fresh] } : s) }), activeSceneId: id }));
    }
    setModalKind(null); setNotice("Salvo nesta sessão");
  };
  const activatePerformance = (item: Performance) => {
    const firstSong = item.songs[0]; const firstScene = firstSong?.scenes[0];
    setState(current => ({ ...current, activePerformanceId: item.id, activeSongId: firstSong?.id ?? "", activeSceneId: firstScene?.id ?? "", tracks: firstScene?.tracks.map(cloneTrack) ?? current.tracks, bpm: firstScene?.bpm ?? current.bpm, masterVolume: firstScene?.masterVolume ?? current.masterVolume })); setPage("Mixer");
  };
  const activateSong = (item: NonNullable<typeof song>) => {
    const firstScene = item.scenes[0];
    if (!perf || !firstScene) return;
    setState(current => ({ ...current, activePerformanceId: perf.id, activeSongId: item.id, activeSceneId: firstScene.id, tracks: firstScene.tracks.map(cloneTrack), bpm: firstScene.bpm, masterVolume: firstScene.masterVolume, isPlaying: false }));
  };
  const adjustBpm = (by: number) => patch({ bpm: Math.max(40, Math.min(240, state.bpm + by)) });
  const tracksWidth = landscape
    ? Math.max(width - 12, compactStrip * 10 + 50)
    : width >= 1100 ? Math.max(width - 36, compactStrip * 10 + 90) : compactStrip * 10 + 120;

  if (!ready) return <View style={styles.loading}><ActivityIndicator size="large" color={C.violet} /><Text style={styles.loadingText}>Abrindo sessão do TinPlayer…</Text></View>;

  return <View style={[styles.app, { paddingTop: Math.max(insets.top, landscape ? 24 : 0), paddingLeft: Math.max(insets.left, landscape ? 48 : 0), paddingRight: Math.max(insets.right, landscape ? 48 : 0), paddingBottom: landscape ? insets.bottom : 0 }]}>
    <StatusBar barStyle="light-content" />
    <View style={[styles.topbar, landscape && { minHeight: 50, height: 50, paddingHorizontal: 8, borderBottomWidth: 1 }]}>
      <View style={[styles.brand, landscape && { paddingRight: 8, marginRight: 6 }]}><View style={styles.brandMark}><Ionicons name="musical-notes" size={landscape ? 18 : 24} color={C.violet} /></View><Text style={[styles.brandTin, landscape && { fontSize: 18 }]}>Tin</Text><Text style={[styles.brandPlayer, landscape && { fontSize: 18 }]}>Player</Text></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.navScroll, landscape && { gap: 2 }]}>{PAGES.map(item => <Pressable key={item.name} onPress={() => setPage(item.name)} style={[styles.navItem, landscape && { minWidth: 60, width: 62, height: 46, gap: 2, paddingHorizontal: 3 }, page === item.name && styles.navItemActive]}><Ionicons name={item.icon} size={landscape ? 16 : 19} color={page === item.name ? "white" : C.muted} /><Text style={[styles.navText, landscape && { fontSize: 8 }, page === item.name && styles.navTextActive]}>{item.name}</Text></Pressable>)}</ScrollView>
      {landscape && <View style={[styles.liveControls, { flexDirection: "row", alignItems: "center", gap: 4 }]}>
        <Pressable onPress={() => { void toggleMetronome(); }} style={[styles.metroButton, state.isPlaying && styles.metroButtonActive]} accessibilityRole="button" accessibilityLabel={state.isPlaying ? "Pausar metrônomo" : "Iniciar metrônomo"}><Ionicons name={state.isPlaying ? "pause" : "play"} size={14} color={state.isPlaying ? "white" : C.muted} /><Text style={[styles.metroButtonText, state.isPlaying && { color: "white" }]}>{state.isPlaying ? "Pausar" : "Play"}</Text></Pressable>
        <Pressable onPress={tapTempo} style={styles.metroButton} accessibilityRole="button" accessibilityLabel="Tap Tempo"><Ionicons name="timer-outline" size={14} color={C.muted} /><Text style={styles.metroButtonText}>Tap</Text></Pressable>
        <View style={[styles.bpmBox, { height: 42, minWidth: 72, gap: 2, paddingHorizontal: 4 }]}><Text style={[styles.bpmLabel, { fontSize: 8 }]}>BPM</Text><Pressable onPress={() => adjustBpm(-1)} hitSlop={5}><Text style={[styles.bpmStep, { fontSize: 15, paddingHorizontal: 1 }]}>−</Text></Pressable><Text style={[styles.bpmValue, { fontSize: 12, minWidth: 20 }]}>{state.bpm}</Text><Pressable onPress={() => adjustBpm(1)} hitSlop={5}><Text style={[styles.bpmStep, { fontSize: 15, paddingHorizontal: 1 }]}>+</Text></Pressable></View>
        <View style={[styles.masterBox, { height: 42, minWidth: 104, paddingHorizontal: 5, gap: 3 }]}><Ionicons name="volume-high" size={14} color="white" /><Pressable onPress={() => patch({ masterVolume: clamp(state.masterVolume - 4) })} hitSlop={5}><Text style={[styles.masterStepText, { fontSize: 13 }]}>−</Text></Pressable><View style={styles.masterTrack}><View style={[styles.masterFill, { width: `${state.masterVolume}%` }]} /></View><Pressable onPress={() => patch({ masterVolume: clamp(state.masterVolume + 4) })} hitSlop={5}><Text style={[styles.masterStepText, { fontSize: 13 }]}>+</Text></Pressable></View>
      </View>}
      {!landscape && <View style={styles.liveBadge}><View style={styles.onlineDot} /><Text style={styles.liveText}>SESSÃO LOCAL</Text></View>}
    </View>
    {page === "Mixer" ? <>
      <ScrollView style={[styles.mainScroll, landscape && { minHeight: 0 }]} scrollEnabled={!landscape} bounces={!landscape} contentContainerStyle={[styles.mainContent, landscape && { flexGrow: 1, minHeight: 0, padding: 4, paddingBottom: 0 }]}>
        <View style={[styles.performanceRow, landscape && { height: 44, marginBottom: 4, gap: 4 }, width < 820 && !landscape && { flexWrap: "wrap" }]}>
          <View style={[styles.performanceCard, landscape && { width: 155, padding: 5, paddingLeft: 10 }, width < 820 && !landscape && { width: "100%", minHeight: 88 }]}><View style={styles.cardAccent} /><Text numberOfLines={1} style={[styles.eyebrow, landscape && { fontSize: 7, letterSpacing: 0 }]}>PERFORMANCE · {song?.name ?? "Música"}</Text><Text numberOfLines={1} style={[styles.performanceName, landscape && { fontSize: 14, marginTop: 3 }]}>{perf?.name ?? "Sem performance"}</Text>{!landscape && <Text style={styles.subline}><Ionicons name="musical-note" size={13} color={C.muted} /> {scene?.name ?? "Cena 1"} · BPM {state.bpm}</Text>}</View>
          <View style={[styles.sceneCarousel, landscape && { height: 40, minHeight: 40 }, width < 820 && !landscape && { width: "100%", minHeight: 62 }]}><IconButton icon="chevron-back" compact={landscape} onPress={() => cycleScene(-1)} /><ScrollView horizontal snapToAlignment="center" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sceneCarouselItems}>{song?.scenes.map((item, index) => <Pressable key={item.id} onPress={() => setScene(item)} style={[styles.sceneCarouselItem, landscape && { minWidth: 112, paddingHorizontal: 7, paddingVertical: 4 }, item.id === state.activeSceneId && styles.sceneCarouselItemActive]}><Text numberOfLines={1} style={[styles.songTitle, landscape && { fontSize: 10 }]}>{String(index + 1).padStart(2, "0")} · {item.name}</Text>{!landscape && <Text numberOfLines={1} style={styles.songSubtitle}>{item.tracks.filter(t => !t.muted).slice(0, 2).map(t => t.instrument).join(" + ")}</Text>}</Pressable>)}</ScrollView><IconButton icon="chevron-forward" compact={landscape} onPress={() => cycleScene(1)} /></View>
        </View>
        <View style={[styles.sectionHeader, landscape && { marginBottom: 4, minHeight: 40 }]}><View><Text style={[styles.sectionTitle, landscape && { fontSize: 11 }]}>MIXER AO VIVO · {state.tracks.length}/16</Text>{!landscape && <Text style={styles.sectionHint}>{state.tracks.length} pistas · deslize horizontalmente</Text>}</View><View style={styles.headerActions}><Pressable onPress={addTrack} disabled={state.tracks.length >= MAX_TRACKS} hitSlop={5} accessibilityRole="button" accessibilityLabel="Adicionar pista" style={[styles.smallAction, landscape && { minHeight: 40, paddingVertical: 7, paddingHorizontal: 9 }, state.tracks.length >= MAX_TRACKS && { opacity: 0.45 }]}><Ionicons name="add-circle-outline" size={landscape ? 16 : 15} color={C.text} /><Text style={[styles.smallActionText, landscape && { fontSize: 10 }]}>Adicionar pista</Text></Pressable><Pressable onPress={() => openCreate("scene")} hitSlop={5} accessibilityRole="button" accessibilityLabel="Adicionar cena" style={[styles.smallAction, landscape && { minHeight: 40, paddingVertical: 7, paddingHorizontal: 9 }]}><Ionicons name="albums-outline" size={landscape ? 16 : 15} color={C.text} /><Text style={[styles.smallActionText, landscape && { fontSize: 10 }]}>Adicionar cena</Text></Pressable><Pressable onPress={saveCurrentScene} hitSlop={5} accessibilityRole="button" accessibilityLabel="Salvar cena" style={[styles.smallAction, landscape && { minHeight: 40, paddingVertical: 7, paddingHorizontal: 9 }]}><Ionicons name="save-outline" size={landscape ? 16 : 15} color={C.text} /><Text style={[styles.smallActionText, landscape && { fontSize: 10 }]}>Salvar cena</Text></Pressable><Pressable onPress={() => setState(s => ({ ...s, tracks: s.tracks.map(t => ({ ...t, muted: false, solo: false })) }))} hitSlop={5} accessibilityRole="button" accessibilityLabel="Desmutar todas as pistas" style={[styles.smallAction, landscape && { minHeight: 40, paddingVertical: 7, paddingHorizontal: 9 }]}><Ionicons name="volume-high-outline" size={landscape ? 16 : 15} color={C.text} /><Text style={[styles.smallActionText, landscape && { fontSize: 10 }]}>Desmutar</Text></Pressable></View></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={landscape && { flex: 1, minHeight: 0 }} contentContainerStyle={[styles.stripsRow, landscape && { paddingBottom: 0, alignItems: "stretch", flexGrow: 1, minHeight: 0 }, { minWidth: tracksWidth }]}>{state.tracks.map((track, index) => <ChannelStrip key={track.id} track={track} index={index} width={compactStrip} compact={landscape} sideBySide onChange={changes => updateTrack(track.id, changes)} onEdit={() => { setEditingTrack(track); }} onMidiEdit={() => setEditingTrack(track)} onSoundFont={() => { void openSoundFontLibrary(index); }} midiActivity={activeMidiTracks.includes(track.id)} onMove={direction => setState(current => ({ ...current, tracks: swapTracks(current.tracks, index, index + direction) }))} onRemove={() => removeTrack(track)} canRemove={state.tracks.length > 1} />)}</ScrollView>
        {!landscape && <View style={styles.helpPanel}><Ionicons name="information-circle-outline" size={18} color="#B98CFF" /><Text style={styles.helpText}>{Platform.OS === "web" ? "O botão TESTAR SOM toca um tom de teste no navegador. Isso permite testar o Preview lateral sem instalar; não verifica o motor Android, MIDI, SoundFonts ou latência." : "O módulo Android inicial usa AudioTrack e MIDI USB para teste de integração. A saída não é FluidSynth/Oboe, e suporte de palco/latência ainda precisa ser validado."}</Text></View>}
      </ScrollView>
    </> : <ScrollView style={styles.pageScroll} contentContainerStyle={styles.pageContent}>
      {page === "Cenas" && <>
        <PageHeading title="Cenas" subtitle={`${perf?.name ?? "Performance"} · ${song?.name ?? "Música"}`} action="Nova cena" onAction={() => openCreate("scene")} />
        <View style={styles.songSelector}><Text style={styles.selectorLabel}>MÚSICAS DA PERFORMANCE</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row", gap: 7, paddingVertical: 9 }}>{perf?.songs.map(item => <Pressable key={item.id} onPress={() => activateSong(item)} style={[styles.filterChip, item.id === song?.id && styles.filterChipActive]}><Text style={[styles.filterText, item.id === song?.id && { color: "white" }]}>{item.name}</Text></Pressable>)}</ScrollView><View style={{ flexDirection: "row", gap: 14, alignItems: "center", justifyContent: "space-between" }}><Pressable onPress={() => openCreate("song")}><Text style={styles.linkText}>+ Nova música</Text></Pressable><Pressable onPress={removeSong} disabled={!song || (perf?.songs.length ?? 0) <= 1} accessibilityRole="button" accessibilityLabel={`Excluir música ${song?.name ?? "atual"}`} style={{ flexDirection: "row", alignItems: "center", gap: 5, opacity: (perf?.songs.length ?? 0) <= 1 ? 0.4 : 1 }}><Ionicons name="trash-outline" size={15} color={C.red} /><Text style={{ color: C.red, fontSize: 11, fontWeight: "700" }}>Excluir música atual</Text></Pressable></View></View>
        {song?.scenes.map((item, idx) => <View key={item.id} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><Pressable onLongPress={() => { setInputName(item.name); setEditingSceneId(item.id); setModalKind("scene"); }} onPress={() => { setScene(item); setPage("Mixer"); }} style={[styles.listCard, { flex: 1 }, item.id === state.activeSceneId && styles.listCardActive]}><View style={[styles.sceneNumber, { backgroundColor: item.id === state.activeSceneId ? C.violet : C.panel2 }]}><Text style={styles.sceneNumberText}>{String(idx + 1).padStart(2, "0")}</Text></View><View style={styles.listText}><Text style={styles.listTitle}>{item.name}</Text><Text style={styles.listSub}>{item.tracks.filter(t => !t.muted).slice(0, 3).map(t => t.instrument).join(" · ")} · {item.bpm} BPM</Text></View><Ionicons name={item.id === state.activeSceneId ? "checkmark-circle" : "chevron-forward"} size={21} color={item.id === state.activeSceneId ? C.green : C.muted} /></Pressable><Pressable onPress={() => { setMidiLearn({ trackId: item.id, control: "scene" }); setNotice(`Mova um CC ou envie Program Change para aprender a cena ${item.name}`); }} style={styles.filterChip}><Text style={styles.filterText}>{midiLearn?.trackId === item.id && midiLearn?.control === "scene" ? "AGUARDANDO…" : state.midiMappings[`${item.id}:scene`] ? "MIDI ✓" : "MIDI LEARN"}</Text></Pressable><Pressable onPress={() => removeScene(item)} disabled={song.scenes.length <= 1} accessibilityRole="button" accessibilityLabel={`Excluir cena ${item.name}`} style={[styles.iconButton, song.scenes.length <= 1 && { opacity: 0.4 }]}><Ionicons name="trash-outline" size={17} color={C.red} /></Pressable></View>)}
      </>}
      {page === "Performances" && <>
        <PageHeading title="Performances" subtitle="Organize músicas e cenas para cada apresentação" action="Nova performance" onAction={() => openCreate("performance")} />
        {state.performances.map(item => <View key={item.id} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><Pressable onPress={() => activatePerformance(item)} style={[styles.performanceListCard, { flex: 1 }, item.id === state.activePerformanceId && styles.listCardActive]}><View style={styles.performanceIcon}><Ionicons name="star" size={21} color={C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>{item.name}</Text><Text style={styles.listSub}>{item.songs.length} música(s) · {item.songs.reduce((n, song) => n + song.scenes.length, 0)} cena(s)</Text></View><Ionicons name={item.id === state.activePerformanceId ? "checkmark-circle" : "chevron-forward"} size={21} color={item.id === state.activePerformanceId ? C.green : C.muted} /></Pressable><Pressable onPress={() => openRenamePerformance(item)} accessibilityRole="button" accessibilityLabel={`Renomear performance ${item.name}`} style={styles.iconButton}><Ionicons name="pencil" size={17} color={C.violet} /></Pressable><Pressable onPress={() => removePerformance(item)} disabled={state.performances.length <= 1} accessibilityRole="button" accessibilityLabel={`Excluir performance ${item.name}`} style={[styles.iconButton, state.performances.length <= 1 && { opacity: 0.4 }]}><Ionicons name="trash-outline" size={17} color={C.red} /></Pressable></View>)}
        <Pressable onPress={() => openCreate("song")} style={styles.outlineAction}><Ionicons name="add-circle-outline" size={18} color={C.violet} /><Text style={styles.linkText}>Adicionar música à performance atual</Text></Pressable>
      </>}
      {page === "Biblioteca" && <>
        <PageHeading title="Biblioteca" subtitle="Instrumentos de exemplo e bancos locais" action="Importar SF2/SF3" onAction={() => { void importSoundFont(); }} />
        <View style={styles.libraryBanner}><Ionicons name="folder-open" size={22} color="#C8A5FF" /><View style={{ flex: 1 }}><Text style={styles.libraryBannerTitle}>Biblioteca do dispositivo</Text><Text style={styles.libraryBannerSub}>SF2/SF3 selecionado pelo Android e copiado para o armazenamento privado do app; nenhum arquivo é enviado à nuvem.</Text></View></View>
        <View style={styles.filterRow}><Pressable onPress={() => setLibraryFilter(libraryFilter === "Favoritos" ? "Todos" : "Favoritos")} style={[styles.filterChip, libraryFilter === "Favoritos" && styles.filterChipActive]}><Text style={styles.filterText}>Favoritos ★</Text></Pressable><Pressable onPress={() => setLibraryTarget((libraryTarget + 1) % state.tracks.length)} style={styles.filterChip}><Text style={styles.filterText}>Destino: {state.tracks[libraryTarget]?.name}</Text></Pressable>{["Todos", "Teclas", "Strings", "Synth", "Bateria"].map(f => <Pressable onPress={() => setLibraryFilter(f)} key={f} style={[styles.filterChip, libraryFilter === f && styles.filterChipActive]}><Text style={[styles.filterText, libraryFilter === f && { color: "white" }]}>{f}</Text></Pressable>)}</View>
        <View style={styles.instrumentGrid}>{INSTRUMENTS.filter((name, i) => (libraryFilter === "Favoritos" ? state.favorites.includes(name) : libraryFilter === "Todos" || (libraryFilter === "Teclas" && [0, 9].includes(i)) || (libraryFilter === "Strings" && i === 1) || (libraryFilter === "Synth" && [2, 7].includes(i)) || (libraryFilter === "Bateria" && i === 5))).map((name, i) => <Pressable key={name} onPress={() => { const next = state.tracks.map((t, ti) => ti === libraryTarget ? { ...t, instrument: name } : t); patch({ tracks: next }); setNotice(`${name} selecionado em ${state.tracks[libraryTarget]?.name}`); }} onLongPress={() => patch({ favorites: state.favorites.includes(name) ? state.favorites.filter(x => x !== name) : [...state.favorites, name] })} style={styles.instrumentCard}><View style={styles.libraryGlyph}><Ionicons name={i === 5 ? "musical-notes" : "musical-note"} size={23} color={C.violet} /></View><Text style={styles.libraryInstrument}>{name}</Text><Text style={styles.instrumentFormat}>Instrumento demonstrativo</Text></Pressable>)}</View>
      </>}
      {page === "Configurações" && <>
        <PageHeading title="Configurações" subtitle="Estado dos módulos e preferências locais" />
        <View style={[styles.songSelector, { marginBottom: 12 }]}>
          <Text style={styles.listTitle}>Ajuda rápida do TinPlayer</Text>
          <Text style={[styles.listSub, { marginBottom: 10 }]}>Resumo das ações principais para preparar e usar o app ao vivo.</Text>
          <HelpTopic title="Inserir e reproduzir sons" text="No Mixer, toque em Escolher SF2/SF3 na pista desejada para selecionar um banco da biblioteca ou importar um arquivo .sf2/.sf3; o banco fica associado à pista. Para tocar, conecte o controlador em Configurações > Controladores MIDI e habilite/configure MIDI na pista. Importante: o estado do Motor de áudio Android abaixo informa os recursos disponíveis; nesta versão, o AudioTrack ainda é um protótipo e não reproduz bancos SoundFont nativamente." />
          <HelpTopic title="Performances" text="Em Performances, toque Nova performance para criar. Use o lápis para renomear e a lixeira para excluir; confirme a exclusão. O app mantém ao menos uma performance." />
          <HelpTopic title="Músicas" text="Em Cenas, escolha uma música nos botões da performance ou toque + Nova música. Use Excluir música atual para removê-la e suas cenas; confirme a ação. É necessário manter ao menos uma música na performance." />
          <HelpTopic title="Cenas e sessão" text="Na página Cenas, crie cenas, selecione-as ou exclua-as pela lixeira. O app protege a última cena da música. Toque Salvar cena no Mixer para gravar alterações de pistas, BPM e volume master; as configurações ficam salvas localmente." />
          <View style={{ borderTopWidth: 1, borderTopColor: C.line, marginTop: 10, paddingTop: 12 }}>
            <Text style={styles.listTitle}>Criado por Eduardo Tinoco</Text>
            <Pressable onPress={() => { void Linking.openURL("mailto:Tinocoapp@gmail.com"); }} accessibilityRole="link" accessibilityLabel="Enviar e-mail para o suporte Tinocoapp@gmail.com"><Text style={[styles.linkText, { marginTop: 5 }]}>Suporte: Tinocoapp@gmail.com</Text></Pressable>
          </View>
        </View>
        <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="sunny-outline" size={21} color={C.green} /></View><View style={styles.listText}><Text style={styles.listTitle}>Tela sempre ligada</Text><Text style={styles.listSub}>Ativa enquanto o TinPlayer está aberto; o Android não exige permissão adicional para isso.</Text></View><View style={styles.readyPill}><Text style={styles.readyText}>ATIVA</Text></View></View>
        {Platform.OS === "android" ? <>
          <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="notifications-outline" size={21} color={C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>Ícone persistente</Text><Text style={styles.listSub}>{notificationAllowed ? "Notificação TinPlayer ativo autorizada" : "Permissão de notificações não concedida"}</Text></View><Pressable onPress={async () => { let result = await Notifications.requestPermissionsAsync(); setNotificationAllowed(result.granted); if (!result.granted) await Linking.openSettings(); }} style={styles.filterChip}><Text style={styles.filterText}>{notificationAllowed ? "ATIVO" : "PERMITIR"}</Text></Pressable></View>
          <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="notifications-off-outline" size={21} color={doNotDisturbActive ? C.green : C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>Silenciar notificações</Text><Text style={styles.listSub}>{!notificationPolicyAccess ? "A autorização especial é controlada pelo Android" : doNotDisturbActive ? "Não Perturbe ativo enquanto o app está aberto" : "Acesso concedido; silenciamento desativado"}</Text></View><Pressable onPress={() => { void requestNotificationPolicyAccess(); }} style={styles.filterChip}><Text style={styles.filterText}>{!notificationPolicyAccess ? "PERMITIR" : doNotDisturbActive ? "DESATIVAR" : "ATIVAR"}</Text></Pressable></View>
        </> : null}
        <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="hardware-chip-outline" size={21} color={C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>Motor de áudio Android</Text><Text style={styles.listSub}>{Platform.OS === "web" ? "Preview: tom via Web Audio; APK próprio exigido para AudioTrack" : engineStatus === "não iniciado" ? "Protótipo AudioTrack · sem SoundFont/Oboe" : engineStatus}</Text></View><Pressable onPress={() => { void playTestTone(); }} style={styles.filterChip}><Text style={styles.filterText}>TESTAR</Text></Pressable></View>
        {Platform.OS === "android" && <View style={[styles.songSelector, { marginBottom: 10 }]}>
          <Text style={styles.listTitle}>Pasta da biblioteca e dos backups</Text>
          <Text style={[styles.listSub, { marginTop: 5 }]}>{externalLibraryDirectory ? "Uma árvore SAF foi autorizada. A busca de SF2/SF3 percorre somente essa pasta e subpastas; o acesso pode ser revogado pelo Android." : "Nenhuma pasta externa selecionada. A sessão permanece salva no armazenamento privado do app."}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 9 }}>
            <Pressable onPress={() => { void chooseExternalLibraryDirectory(); }} style={styles.filterChip}><Text style={styles.filterText}>{externalLibraryDirectory ? "ALTERAR PASTA" : "ESCOLHER PASTA"}</Text></Pressable>
            {externalLibraryDirectory && <Pressable onPress={() => { void restoreExternalSession(); }} style={styles.filterChip}><Text style={styles.filterText}>RESTAURAR BACKUP</Text></Pressable>}
          </View>
        </View>}
        {Platform.OS === "android" && <>
          <View style={[styles.songSelector, { marginBottom: 10 }]}>
            <Text style={styles.listTitle}>Buffer de áudio · frames por canal</Text>
            <Text style={[styles.listSub, { marginTop: 5 }]}>Valores menores podem reduzir o atraso, mas podem causar estalos ou falhas. O app respeita o mínimo informado pelo aparelho; mudar o valor reinicia a saída de áudio.</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {AUDIO_BUFFER_OPTIONS.map(value => <Pressable key={value} onPress={() => selectAudioBuffer(value)} style={[styles.filterChip, audioBufferFrames === value && styles.filterChipActive]}><Text style={[styles.filterText, audioBufferFrames === value && { color: "white" }]}>{value === 0 ? "Auto" : String(value)}</Text></Pressable>)}
            </View>
            <Text style={[styles.listSub, { marginTop: 9 }]}>{audioDiagnostics ? `Saída: ${audioDiagnostics.routedDevice} · ${audioDiagnostics.sampleRate} Hz · burst nativo ${audioDiagnostics.deviceFramesPerBurst} frames · bloco render ${audioDiagnostics.renderFrames} frames (${audioDiagnostics.renderBlockDurationMs.toFixed(1)} ms nominais) · fila ${audioDiagnostics.bufferFrames || "aguardando teste"}/${audioDiagnostics.bufferCapacityFrames} frames (${audioDiagnostics.bufferDurationMs.toFixed(1)} ms nominais) · underruns ${audioDiagnostics.underruns}` : "Toque TESTAR para abrir a saída e consultar os valores efetivos. Durações são nominais; não representam latência acústica total."}</Text>
          </View>
          <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="pulse-outline" size={21} color={C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>Entrada MIDI · despacho USB</Text><Text style={styles.listSub}>{midiDispatchDelayMs === null ? "Aguardando mensagem MIDI com timestamp válido" : `${midiDispatchDelayMs.toFixed(1)} ms entre timestamp MIDI e processamento nativo. Não mede a latência acústica total.`}</Text></View></View>
        </>}
        <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="git-network-outline" size={21} color={C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>Controladores MIDI</Text><Text style={styles.listSub}>{Platform.OS === "web" ? "MIDI físico exige APK Android" : `${connectedMidiIds.length} conectado(s) · ${midiDevices.length} encontrado(s) · ${midiCount} mensagem(ns)`}</Text></View><Pressable onPress={() => { void scanMidi(); }} style={styles.filterChip}><Text style={styles.filterText}>{scanningMidi ? "BUSCANDO" : "BUSCAR"}</Text></Pressable></View>
        {midiDevices.map(device => <View key={device.id} style={styles.listCard}><View style={styles.listText}><Text style={styles.listTitle}>{device.name}</Text><Text style={styles.listSub}>{device.manufacturer} {device.product} · {device.outputPorts} porta(s) de entrada para o app</Text></View>{connectedMidiIds.includes(device.id) ? <Pressable onPress={() => disconnectMidi(device.id)} style={styles.pendingPill}><Text style={styles.pendingText}>DESCONECTAR</Text></Pressable> : connectingMidiIds.includes(device.id) ? <View style={styles.pendingPill}><Text style={styles.pendingText}>CONECTANDO</Text></View> : <Pressable onPress={() => { void connectMidi(device); }} style={styles.confirmButton}><Text style={styles.confirmText}>CONECTAR</Text></Pressable>}</View>)}
        <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="volume-high-outline" size={21} color={C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>Volume master via MIDI</Text><Text style={styles.listSub}>{state.midiMappings["master:masterVolume"] ? `MIDI Learn · CC ${state.midiMappings["master:masterVolume"].cc}` : state.midiMasterVolumeCc === null ? "Controle MIDI desativado" : `Control Change CC ${state.midiMasterVolumeCc} · padrão CC 7`}</Text></View><Pressable onPress={() => { setMidiLearn({ trackId: "master", control: "masterVolume" }); setNotice("Mova um controle CC para aprender o volume master"); }} style={styles.filterChip}><Text style={styles.filterText}>{midiLearn?.trackId === "master" ? "AGUARDANDO…" : "APRENDER"}</Text></Pressable><Pressable onPress={() => patch({ midiMasterVolumeCc: state.midiMasterVolumeCc === null ? 7 : null, midiMappings: Object.fromEntries(Object.entries(state.midiMappings).filter(([key]) => key !== "master:masterVolume")) })} style={styles.filterChip}><Text style={styles.filterText}>{state.midiMasterVolumeCc === null ? "ATIVAR CC 7" : "DESATIVAR"}</Text></Pressable></View>
        {state.midiMasterVolumeCc !== null ? <MidiStepper label="CC de volume master" value={state.midiMasterVolumeCc} suffix="" min={0} max={127} onChange={midiMasterVolumeCc => patch({ midiMasterVolumeCc })} /> : null}
        <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="save-outline" size={21} color={C.green} /></View><View style={styles.listText}><Text style={styles.listTitle}>Sessão e cenas</Text><Text style={styles.listSub}>Salvas localmente neste dispositivo</Text></View><View style={styles.readyPill}><Text style={styles.readyText}>ATIVO</Text></View></View>
        <Pressable onPress={() => { setState(createDefaultState()); setNotice("Sessão de demonstração restaurada"); }} style={styles.outlineAction}><Ionicons name="refresh" size={18} color={C.violet} /><Text style={styles.linkText}>Restaurar sessão demonstrativa</Text></Pressable>
        <Text style={styles.disclaimer}>Projeto pessoal, sem publicação em lojas. Áudio/MIDI de palco só estará pronto após integração nativa e teste no dispositivo físico.</Text>
      </>}
    </ScrollView>}
    {notice ? <View style={styles.toast}><Ionicons name="information-circle" size={18} color="white" /><Text style={styles.toastText}>{notice}</Text></View> : null}
    <Modal visible={!!modalKind} transparent animationType="fade" onRequestClose={() => setModalKind(null)}><View style={styles.modalShade}><View style={styles.modalCard}><Text style={styles.modalTitle}>{modalKind === "performance" ? editingPerformanceId ? "Renomear performance" : "Nova performance" : modalKind === "song" ? "Nova música" : editingSceneId ? "Renomear cena" : "Nova cena"}</Text><TextInput value={inputName} onChangeText={setInputName} placeholder="Digite um nome" placeholderTextColor="#777C8B" autoFocus style={styles.nameInput} returnKeyType="done" onSubmitEditing={createItem} /><View style={styles.modalActions}><Pressable onPress={() => setModalKind(null)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancelar</Text></Pressable><Pressable onPress={createItem} style={styles.confirmButton}><Text style={styles.confirmText}>{editingPerformanceId || editingSceneId ? "Salvar" : "Criar"}</Text></Pressable></View></View></View></Modal>
    <Modal visible={!!editingTrack} transparent animationType="slide" onRequestClose={() => setEditingTrack(null)}>
      <View style={styles.modalShade}><View style={[styles.modalCard, styles.editorCard]}>
        <Text style={styles.modalTitle}>Pista {editingTrack ? state.tracks.findIndex(t => t.id === editingTrack.id) + 1 : ""} · MIDI</Text>
        <ScrollView style={styles.editorScroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.selectorLabel}>NOME DA PISTA</Text>
          <TextInput value={editingTrack?.name ?? ""} onChangeText={v => setEditingTrack(current => current ? { ...current, name: v } : current)} placeholder="Nome da pista" placeholderTextColor="#777C8B" style={styles.nameInput} />
          <Text style={styles.selectorLabel}>MIDI LEARN · escolha uma função e mova um controle físico</Text>{(["volume", "pan", "reverb", "delay", "solo", "mute"] as MidiLearnControl[]).map(control => { const mapping = editingTrack ? state.midiMappings[`${editingTrack.id}:${control}`] : undefined; return <Pressable key={control} onPress={() => { if (editingTrack) { setMidiLearn({ trackId: editingTrack.id, control }); setNotice(`Mova um controle MIDI para aprender ${control}`); } }} style={styles.filterChip}><Text style={styles.filterText}>{midiLearn?.trackId === editingTrack?.id && midiLearn?.control === control ? "AGUARDANDO MIDI…" : mapping ? `${control.toUpperCase()} · CC ${mapping.cc}` : `Aprender ${control.toUpperCase()}`}</Text></Pressable>; })}
          <Pressable onPress={() => setEditingTrack(current => current ? { ...current, midiEnabled: !current.midiEnabled } : current)} style={[styles.midiToggle, editingTrack?.midiEnabled && styles.filterChipActive]}><Text style={styles.filterText}>{editingTrack?.midiEnabled ? "MIDI ATIVO NESTA PISTA" : "MIDI DESATIVADO"}</Text></Pressable>
          <Text style={styles.selectorLabel}>CONTROLADOR DE ENTRADA MIDI</Text>
          <View style={{ gap: 6, marginVertical: 8 }}>
            <Pressable onPress={() => setEditingTrack(current => current ? { ...current, midiDeviceKey: null } : current)} style={{ padding: 10, borderRadius: 8, backgroundColor: editingTrack?.midiDeviceKey === null ? C.violet2 : C.panel2 }}><Text style={styles.filterText}>Todos os controladores</Text></Pressable>
            {midiDevices.filter(device => device.outputPorts > 0).map(device => <Pressable key={device.key} onPress={() => setEditingTrack(current => current ? { ...current, midiDeviceKey: device.key } : current)} style={{ padding: 10, borderRadius: 8, backgroundColor: editingTrack?.midiDeviceKey === device.key ? C.violet2 : C.panel2 }}><Text numberOfLines={1} style={styles.filterText}>{device.name}{connectedMidiIds.includes(device.id) ? " · conectado" : " · conectando"}</Text></Pressable>)}
            {!midiDevices.some(device => device.outputPorts > 0) ? <Text style={styles.editorHint}>Nenhum controlador disponível; conecte-o ao telefone e a lista será atualizada.</Text> : null}
          </View>
          <MidiStepper label="Canal de entrada" value={editingTrack?.midiChannel ?? 1} suffix="" min={1} max={16} onChange={midiChannel => setEditingTrack(current => current ? { ...current, midiChannel } : current)} />
          <MidiStepper label="Oitava / transposição" value={editingTrack?.octaveShift ?? 0} suffix=" oit" min={-4} max={4} onChange={octaveShift => setEditingTrack(current => current ? { ...current, octaveShift } : current)} />
          <MidiStepper label="Primeira tecla aceita" value={editingTrack?.midiLowNote ?? 0} suffix="" min={0} max={Math.max(0, (editingTrack?.midiHighNote ?? 127) - 1)} onChange={midiLowNote => setEditingTrack(current => current ? { ...current, midiLowNote } : current)} />
          <MidiStepper label="Última tecla aceita" value={editingTrack?.midiHighNote ?? 127} suffix="" min={Math.min(127, (editingTrack?.midiLowNote ?? 0) + 1)} max={127} onChange={midiHighNote => setEditingTrack(current => current ? { ...current, midiHighNote } : current)} />
          <MidiStepper label="Alcance de pitch bend" value={editingTrack?.pitchBendRange ?? 2} suffix=" semitons" min={0} max={24} onChange={pitchBendRange => setEditingTrack(current => current ? { ...current, pitchBendRange } : current)} />
          <Pressable onPress={() => editingTrack && void previewMidiNote(editingTrack)} style={styles.outlineAction}><Ionicons name="musical-note" size={17} color={C.violet} /><Text style={styles.linkText}>{Platform.OS === "web" ? "Simular nota C4 no navegador" : "Testar nota nesta pista"}</Text></Pressable>
          <Text style={styles.editorHint}>{Platform.OS === "web" ? "Simulação de canal/filtro/oitava usa o mesmo modelo compartilhado; saída é somente tom Web Audio. Sem MIDI físico, SF2 ou latência Android." : "Canal, filtro, oitava e pitch bend são enviados ao módulo nativo. O áudio continua sujeito a validação no aparelho."}</Text>
        </ScrollView>
        <View style={styles.modalActions}><Pressable onPress={() => setEditingTrack(null)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancelar</Text></Pressable><Pressable onPress={() => { if (editingTrack) updateTrack(editingTrack.id, { ...editingTrack }); setEditingTrack(null); }} style={styles.confirmButton}><Text style={styles.confirmText}>Salvar parâmetros</Text></Pressable></View>
      </View></View>
    </Modal>
    <Modal visible={soundFontModal} transparent animationType="slide" onRequestClose={() => setSoundFontModal(false)}>
      <View style={styles.modalShade}><View style={[styles.modalCard, styles.editorCard]}>
        <Text style={styles.modalTitle}>SoundFonts · Pista {soundFontTarget === null ? "—" : soundFontTarget + 1}</Text>
        {Platform.OS === "web" ? <Text style={styles.editorHint}>Na prévia Web é possível testar os controles MIDI e a navegação; esta plataforma não carrega nem reproduz SF2/SF3.</Text> : <>
          <Text style={styles.editorHint}>Biblioteca privada persistente do TinPlayer. Selecione um banco para esta pista ou importe um novo.</Text>
          <ScrollView style={styles.soundFontList}>{soundFonts.map(entry => <Pressable key={entry.id} onPress={() => { void assignSoundFontEntry(entry); }} style={styles.listCard}><View style={styles.listText}><Text style={styles.listTitle}>{entry.name}</Text><Text style={styles.listSub}>{entry.format} · {(entry.sizeBytes / 1_048_576).toFixed(1)} MB</Text></View><Ionicons name="checkmark-circle-outline" size={20} color={C.violet} /></Pressable>)}</ScrollView>
          {!soundFonts.length ? <Text style={styles.editorHint}>Biblioteca vazia. Importe um arquivo .sf2 ou .sf3 para começar.</Text> : null}
          <Pressable onPress={() => { void importSoundFont(); }} style={styles.outlineAction}><Ionicons name="cloud-upload-outline" size={17} color={C.violet} /><Text style={styles.linkText}>Importar SF2/SF3 do dispositivo</Text></Pressable>
        </>}
        <View style={styles.modalActions}><Pressable onPress={() => setSoundFontModal(false)} style={styles.cancelButton}><Text style={styles.cancelText}>Fechar</Text></Pressable></View>
      </View></View>
    </Modal>
  </View>;
}

function HelpTopic({ title, text }: { title: string; text: string }) {
  return <View style={{ marginTop: 9 }}><Text style={{ color: C.text, fontSize: 11, fontWeight: "800", marginBottom: 3 }}>{title}</Text><Text style={{ color: C.muted, fontSize: 10, lineHeight: 15 }}>{text}</Text></View>;
}

function PageHeading({ title, subtitle, action, onAction }: { title: string; subtitle: string; action?: string; onAction?: () => void }) {
  return <View style={styles.pageHeading}><View style={{ flex: 1 }}><Text style={styles.pageTitle}>{title}</Text><Text style={styles.pageSubtitle}>{subtitle}</Text></View>{action ? <Pressable onPress={onAction} style={styles.primaryAction}><Ionicons name="add" size={17} color="white" /><Text style={styles.primaryActionText}>{action}</Text></Pressable> : null}</View>;
}

function MidiStepper({ label, value, suffix, min, max, onChange }: { label: string; value: number; suffix: string; min: number; max: number; onChange: (value: number) => void }) {
  return <View style={styles.midiStepRow}><Text style={styles.midiStepLabel}>{label}</Text><Pressable onPress={() => onChange(Math.max(min, value - 1))} style={styles.midiStepButton} accessibilityLabel={`Diminuir ${label}`}><Text style={styles.midiStepSign}>−</Text></Pressable><Text style={styles.midiStepValue}>{value}{suffix}</Text><Pressable onPress={() => onChange(Math.min(max, value + 1))} style={styles.midiStepButton} accessibilityLabel={`Aumentar ${label}`}><Text style={styles.midiStepSign}>+</Text></Pressable></View>;
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: C.bg }, loading: { flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", gap: 14 }, loadingText: { color: C.muted, fontSize: 14 },
  topbar: { minHeight: 64, borderBottomColor: C.violet, borderBottomWidth: 2, flexDirection: "row", alignItems: "center", paddingHorizontal: 15, backgroundColor: "#101116" },
  brand: { flexDirection: "row", alignItems: "center", paddingRight: 15, marginRight: 12, borderRightWidth: 1, borderRightColor: C.line }, brandMark: { marginRight: 5 }, brandTin: { color: C.violet, fontWeight: "900", fontSize: 21 }, brandPlayer: { color: C.text, fontWeight: "900", fontSize: 21 },
  navScroll: { alignItems: "center", gap: 5 }, navItem: { minWidth: 80, height: 58, alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 8, borderBottomWidth: 3, borderBottomColor: "transparent" }, navItemActive: { backgroundColor: "#281546", borderBottomColor: C.violet }, navText: { fontSize: 10, color: C.muted, fontWeight: "700" }, navTextActive: { color: "white" },
  liveBadge: { flexDirection: "row", alignItems: "center", gap: 5, marginLeft: "auto", paddingLeft: 7 }, onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.green }, liveText: { fontSize: 8, color: C.muted, fontWeight: "800" },
  mainScroll: { flex: 1 }, mainContent: { padding: 13, paddingBottom: 15 }, performanceRow: { flexDirection: "row", gap: 10, alignItems: "stretch", marginBottom: 15 }, performanceCard: { width: 225, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 12, padding: 12, paddingLeft: 18, justifyContent: "center", overflow: "hidden" }, cardAccent: { position: "absolute", left: 0, top: 0, bottom: 0, width: 5, backgroundColor: C.violet }, eyebrow: { color: C.muted, fontSize: 10, fontWeight: "800", letterSpacing: 1 }, performanceName: { color: C.text, fontSize: 19, fontWeight: "900", marginTop: 5 }, subline: { color: C.muted, fontSize: 10, marginTop: 8 },
  songCard: { flex: 1, minWidth: 180, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: 7 }, songText: { flex: 1, alignItems: "center", paddingHorizontal: 4 }, songTitle: { color: C.text, fontSize: 14, fontWeight: "800", textAlign: "center" }, songSubtitle: { color: C.muted, fontSize: 10, marginTop: 5 },
  sceneCarousel: { flex: 1, minWidth: 150, minHeight: 58, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 10, flexDirection: "row", alignItems: "center", paddingHorizontal: 3 }, sceneCarouselItems: { alignItems: "center", gap: 4, paddingHorizontal: 3 }, sceneCarouselItem: { minWidth: 132, maxWidth: 210, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 7, justifyContent: "center" }, sceneCarouselItemActive: { backgroundColor: C.violet2 },
  liveControls: { flexDirection: "row", gap: 7, alignItems: "stretch" }, vizCard: { display: "none", minWidth: 105, backgroundColor: C.panel, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 9 }, wave: { height: 35, flexDirection: "row", alignItems: "center", gap: 4 }, waveBar1: { height: 16, width: 4, backgroundColor: C.violet, borderRadius: 3 }, waveBar2: { height: 28, width: 4, backgroundColor: "#B743FF", borderRadius: 3 }, waveBar3: { height: 20, width: 4, backgroundColor: C.violet, borderRadius: 3 }, waveBar4: { height: 33, width: 4, backgroundColor: "#7C39F2", borderRadius: 3 }, waveBar5: { height: 22, width: 4, backgroundColor: C.violet, borderRadius: 3 }, waveBar6: { height: 29, width: 4, backgroundColor: "#B743FF", borderRadius: 3 }, waveBar7: { height: 12, width: 4, backgroundColor: C.violet, borderRadius: 3 }, vizText: { color: C.muted, fontSize: 7, fontWeight: "800", marginTop: 5 },
  playHero: { width: 80, alignItems: "center", justifyContent: "center", backgroundColor: C.violet2, borderRadius: 12, gap: 3 }, loopButton: { width: 67, alignItems: "center", justifyContent: "center", backgroundColor: C.panel2, borderColor: C.line, borderWidth: 1, borderRadius: 12, gap: 3 }, playLabel: { color: "white", fontSize: 9, fontWeight: "900" }, metroButton: { minWidth: 50, height: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 7, backgroundColor: C.panel2, borderColor: C.line, borderWidth: 1, borderRadius: 9 }, metroButtonActive: { minWidth: 62, backgroundColor: C.violet2, borderColor: C.violet }, metroButtonText: { color: C.muted, fontSize: 9, fontWeight: "900" }, activeButton: { backgroundColor: C.violet },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 9, gap: 10 }, sectionTitle: { color: C.text, fontSize: 14, fontWeight: "900", letterSpacing: 0.6 }, sectionHint: { color: C.muted, fontSize: 10, marginTop: 3 }, headerActions: { flexDirection: "row", gap: 6 }, smallAction: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, borderRadius: 7, paddingVertical: 7, paddingHorizontal: 8 }, smallActionText: { color: C.text, fontSize: 9, fontWeight: "700" },
  stripsRow: { alignItems: "stretch", paddingBottom: 9 }, helpPanel: { marginTop: 9, padding: 10, backgroundColor: "#1A1424", borderColor: "#482A6C", borderWidth: 1, borderRadius: 9, flexDirection: "row", alignItems: "flex-start", gap: 8 }, helpText: { color: "#C4B4D7", fontSize: 10, lineHeight: 15, flex: 1 },
  iconButton: { minWidth: 36, height: 38, backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, borderRadius: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 }, compactButton: { minWidth: 32, height: 33 }, iconLabel: { color: C.muted, fontSize: 8, marginTop: 2 },
  bpmBox: { flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8, height: 42 }, bpmLabel: { color: C.muted, fontSize: 9, fontWeight: "800" }, bpmValue: { color: C.text, fontSize: 15, fontWeight: "900", minWidth: 29, textAlign: "center" }, bpmStep: { color: "white", fontSize: 18, fontWeight: "700", paddingHorizontal: 4 }, masterBox: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8, height: 42, minWidth: 135 }, masterStep: { paddingHorizontal: 3 }, masterStepText: { color: C.muted, fontSize: 16 }, masterTrack: { height: 7, flex: 1, backgroundColor: "#404451", borderRadius: 6, overflow: "hidden" }, masterFill: { height: 7, backgroundColor: C.violet, borderRadius: 6 },
  pageScroll: { flex: 1 }, pageContent: { padding: 18, maxWidth: 900, width: "100%", alignSelf: "center", paddingBottom: 40 }, pageHeading: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 19, marginTop: 7 }, pageTitle: { color: C.text, fontSize: 25, fontWeight: "900" }, pageSubtitle: { color: C.muted, fontSize: 12, marginTop: 4 }, primaryAction: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: C.violet2, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 9 }, primaryActionText: { color: "white", fontSize: 11, fontWeight: "800" },
  songSelector: { padding: 15, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 12, marginBottom: 12 }, selectorLabel: { color: C.muted, fontSize: 9, fontWeight: "900", letterSpacing: 1 }, songSelectorTitle: { color: C.text, fontSize: 16, fontWeight: "800", marginVertical: 5 }, linkText: { color: "#C69CFF", fontSize: 11, fontWeight: "700" }, listCard: { minHeight: 65, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 11, padding: 11, marginBottom: 8 }, listCardActive: { borderColor: C.violet, borderWidth: 1.5 }, sceneNumber: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" }, sceneNumberText: { color: "white", fontWeight: "900", fontSize: 14 }, listText: { flex: 1 }, listTitle: { color: C.text, fontSize: 13, fontWeight: "800" }, listSub: { color: C.muted, fontSize: 10, marginTop: 4 }, performanceListCard: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: 13, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 11, padding: 13, marginBottom: 9 }, performanceIcon: { width: 42, height: 42, borderRadius: 11, backgroundColor: "#2A1B3C", alignItems: "center", justifyContent: "center" }, outlineAction: { borderWidth: 1, borderColor: "#69469B", borderRadius: 10, padding: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 8 },
  libraryBanner: { flexDirection: "row", gap: 11, alignItems: "center", backgroundColor: "#211931", borderWidth: 1, borderColor: "#4C3269", borderRadius: 12, padding: 14, marginBottom: 13 }, libraryBannerTitle: { color: C.text, fontWeight: "800", fontSize: 13 }, libraryBannerSub: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 4 }, filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 12 }, filterChip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 20, backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line }, filterChipActive: { backgroundColor: C.violet2, borderColor: C.violet }, filterText: { color: C.muted, fontSize: 10, fontWeight: "700" }, instrumentGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 }, instrumentCard: { width: 145, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 12, padding: 12 }, libraryGlyph: { width: 40, height: 37, alignItems: "center", justifyContent: "center", backgroundColor: "#281A3B", borderRadius: 8, marginBottom: 7 }, libraryInstrument: { color: C.text, fontWeight: "800", fontSize: 11 }, instrumentFormat: { color: C.muted, fontSize: 9, marginTop: 4 },
  settingCard: { minHeight: 70, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 11, padding: 13, marginBottom: 9 }, settingIcon: { width: 40, height: 40, backgroundColor: "#281A3B", borderRadius: 10, alignItems: "center", justifyContent: "center" }, pendingPill: { backgroundColor: "#34291A", borderRadius: 20, padding: 7 }, pendingText: { color: "#FFC56F", fontSize: 8, fontWeight: "900" }, readyPill: { backgroundColor: "#142D25", borderRadius: 20, padding: 7 }, readyText: { color: C.green, fontSize: 8, fontWeight: "900" }, disclaimer: { color: C.muted, fontSize: 10, lineHeight: 16, marginTop: 18 },
  toast: { position: "absolute", bottom: 75, alignSelf: "center", maxWidth: "90%", flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#37313F", paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: "#6A5880" }, toastText: { color: "white", fontSize: 11, fontWeight: "700" }, modalShade: { flex: 1, backgroundColor: "#000B", justifyContent: "center", alignItems: "center", padding: 18 }, modalCard: { width: "100%", maxWidth: 420, backgroundColor: "#1A1C25", borderColor: C.line, borderWidth: 1, borderRadius: 16, padding: 19 }, modalTitle: { color: C.text, fontSize: 18, fontWeight: "900", marginBottom: 12 }, nameInput: { height: 46, color: C.text, backgroundColor: C.bg, borderColor: C.line, borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, marginBottom: 15 }, modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 12 }, cancelButton: { paddingVertical: 10, paddingHorizontal: 13, backgroundColor: C.panel2, borderRadius: 8 }, cancelText: { color: C.muted, fontWeight: "700", fontSize: 11 }, confirmButton: { paddingVertical: 10, paddingHorizontal: 17, backgroundColor: C.violet2, borderRadius: 8 }, confirmText: { color: "white", fontWeight: "800", fontSize: 11 }, instrumentPick: { flexDirection: "row", flexWrap: "wrap", gap: 6, maxHeight: 160 },
  editorCard: { maxHeight: "90%" }, editorScroll: { flexGrow: 0, maxHeight: 470 }, midiToggle: { marginVertical: 8, alignItems: "center", borderRadius: 8, padding: 10, backgroundColor: C.panel2 }, midiStepRow: { minHeight: 46, flexDirection: "row", alignItems: "center", borderBottomColor: C.line, borderBottomWidth: 1 }, midiStepLabel: { flex: 1, color: C.muted, fontSize: 11, fontWeight: "700" }, midiStepButton: { width: 34, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 7, backgroundColor: C.panel2 }, midiStepSign: { color: "white", fontSize: 20, fontWeight: "700" }, midiStepValue: { minWidth: 72, textAlign: "center", color: C.text, fontWeight: "900", fontSize: 12 }, editorHint: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 10 }, soundFontList: { maxHeight: 300 },
});
