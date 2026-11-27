import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ChannelStrip } from "@/components/mixer/ChannelStrip";
import { clamp, createDefaultState, type Performance, type Scene, type TinPlayerState, type Track } from "@/lib/tinplayer/model";
import { loadTinPlayerState, saveTinPlayerState } from "@/lib/tinplayer/persistence";
import { playPreviewTestTone } from "@/lib/tinplayer/audioPreview";
import { tinPlayerNative, type MidiDeviceInfo } from "tinplayer-native";
import * as DocumentPicker from "expo-document-picker";

const C = { bg: "#0C0D12", panel: "#171923", panel2: "#20232E", line: "#303342", text: "#F7F6FA", muted: "#A8ACBC", violet: "#9A40F2", violet2: "#6D24E6", green: "#25D78A", red: "#E3485B" };
type Page = "Mixer" | "Cenas" | "Performances" | "Biblioteca" | "Configurações";
type ModalKind = "performance" | "song" | "scene" | null;
const PAGES: { name: Page; icon: keyof typeof Ionicons.glyphMap }[] = [
  { name: "Mixer", icon: "grid" }, { name: "Cenas", icon: "albums" }, { name: "Performances", icon: "star" }, { name: "Biblioteca", icon: "folder-open" }, { name: "Configurações", icon: "settings" },
];
const INSTRUMENTS = ["Grand Piano", "Strings Ens.", "Warm Pad", "Electric Bass", "Brass Section", "Drum Kit", "Choir", "Lead Synth", "Sample Player", "Vintage Keys"];

function IconButton({ icon, label, onPress, active = false, compact = false }: { icon: keyof typeof Ionicons.glyphMap; label?: string; onPress: () => void; active?: boolean; compact?: boolean }) {
  return <Pressable onPress={onPress} style={[styles.iconButton, compact && styles.compactButton, active && styles.activeButton]}><Ionicons name={icon} size={compact ? 17 : 20} color={active ? "white" : C.muted} />{label ? <Text style={[styles.iconLabel, active && { color: "white" }]}>{label}</Text> : null}</Pressable>;
}

export function TinPlayerApp() {
  const { width } = useWindowDimensions();
  const [state, setState] = useState<TinPlayerState>(createDefaultState);
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState<Page>("Mixer");
  const [modalKind, setModalKind] = useState<ModalKind>(null);
  const [inputName, setInputName] = useState("");
  const [libraryFilter, setLibraryFilter] = useState("Todos");
  const [notice, setNotice] = useState("");
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [engineStatus, setEngineStatus] = useState("não iniciado");
  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>([]);
  const [connectedMidiId, setConnectedMidiId] = useState<number | null>(null);
  const [connectingMidiId, setConnectingMidiId] = useState<number | null>(null);
  const [midiCount, setMidiCount] = useState(0);
  const [scanningMidi, setScanningMidi] = useState(false);
  const compactStrip = width >= 1300 ? Math.max(124, Math.min(158, (width - 110) / 10)) : 145;
  const perf = useMemo(() => state.performances.find(p => p.id === state.activePerformanceId) ?? state.performances[0], [state]);
  const song = useMemo(() => perf?.songs.find(s => s.id === state.activeSongId) ?? perf?.songs[0], [perf, state.activeSongId]);
  const scene = useMemo(() => song?.scenes.find(s => s.id === state.activeSceneId) ?? song?.scenes[0], [song, state.activeSceneId]);

  useEffect(() => { let alive = true; loadTinPlayerState().then(saved => { if (alive) { setState(saved); setReady(true); } }); return () => { alive = false; }; }, []);
  useEffect(() => { if (ready) saveTinPlayerState(state).catch(() => setNotice("Falha ao salvar sessão local")); }, [state, ready]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), 2500); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => {
    const subscription = tinPlayerNative.addMidiMessageListener(() => setMidiCount(n => n + 1));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!ready || Platform.OS === "web") return;
    tinPlayerNative.setTrackMidiRouting(state.tracks.map(track => track.midiChannel));
    const averageReverb = state.tracks.length ? state.tracks.reduce((sum, track) => sum + track.fx.reverb, 0) / state.tracks.length : 0;
    tinPlayerNative.configureEffects(averageReverb / 100, 0);
  }, [ready, state.tracks]);

  const importSoundFont = async () => {
    if (Platform.OS === "web" || !tinPlayerNative.isAvailable) { setNotice("A importação SF2/SF3 exige o APK Android próprio do TinPlayer"); return; }
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      if (!/\.sf[23]$/i.test(asset.name)) { setNotice("Escolha um arquivo .sf2 ou .sf3"); return; }
      const loaded = await tinPlayerNative.loadSoundFont(asset.uri);
      setNotice(`SoundFont carregado: ${asset.name} (ID ${loaded.id})`);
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
    setNotice("Tom de teste Android iniciado; latência ainda não validada");
  };

  const scanMidi = async () => {
    if (!tinPlayerNative.isAvailable) { setNotice(Platform.OS === "web" ? "A tela lateral reproduz tom via Web Audio, mas MIDI nativo requer o APK Android" : "O módulo MIDI requer o APK próprio do TinPlayer"); return; }
    setScanningMidi(true);
    try {
      const devices = await tinPlayerNative.scanMidiDevices();
      setMidiDevices(devices);
      setNotice(devices.length ? `${devices.length} dispositivo(s) MIDI encontrado(s)` : "Nenhum dispositivo MIDI encontrado; conecte o teclado via USB e tente novamente");
    } catch { setNotice("Falha ao consultar dispositivos MIDI Android"); }
    finally { setScanningMidi(false); }
  };

  const connectMidi = async (device: MidiDeviceInfo) => {
    if (connectingMidiId !== null) return;
    if (device.outputPorts < 1) { setNotice("O dispositivo não anuncia porta de saída MIDI"); return; }
    setConnectingMidiId(device.id);
    try {
      const audioStarted = await tinPlayerNative.startAudio();
      if (!audioStarted) { setNotice("Não foi possível iniciar áudio; dispositivo MIDI não conectado"); return; }
      const connected = await tinPlayerNative.connectMidiOutputPort(device.id, 0);
      if (connected) { setConnectedMidiId(device.id); setEngineStatus("AudioTrack ativo · MIDI conectado"); setNotice(`Entrada MIDI conectada: ${device.name}`); }
      else setNotice(`Não foi possível abrir a porta de saída MIDI de ${device.name}`);
    } catch { setNotice(`Erro ao conectar ${device.name}`); }
    finally { setConnectingMidiId(null); }
  };

  const disconnectMidi = () => {
    if (connectedMidiId !== null) tinPlayerNative.disconnectMidi(connectedMidiId);
    setConnectedMidiId(null);
    setNotice("Entrada MIDI desconectada");
  };

  const patch = (partial: Partial<TinPlayerState>) => setState(current => ({ ...current, ...partial }));
  const updateTrack = (id: string, changes: Partial<Track>) => setState(current => ({ ...current, tracks: current.tracks.map(t => t.id === id ? { ...t, ...changes } : t) }));
  const setScene = (next: Scene) => setState(current => ({ ...current, activeSceneId: next.id, tracks: next.tracks.map(t => ({ ...t, eq: { ...t.eq }, fx: { ...t.fx } })), bpm: next.bpm, masterVolume: next.masterVolume, isPlaying: false }));
  const saveCurrentScene = () => {
    if (!perf || !song || !scene) return;
    const updatedScene = { ...scene, bpm: state.bpm, tracks: state.tracks.map(t => ({ ...t, eq: { ...t.eq }, fx: { ...t.fx } })), masterVolume: state.masterVolume };
    patch({ performances: state.performances.map(p => p.id !== perf.id ? p : { ...p, songs: p.songs.map(s => s.id !== song.id ? s : { ...s, scenes: s.scenes.map(sc => sc.id === scene.id ? updatedScene : sc) }) }) });
    setNotice("Cena salva");
  };
  const cycleScene = (direction: number) => {
    if (!song?.scenes.length) return;
    const at = Math.max(0, song.scenes.findIndex(s => s.id === state.activeSceneId));
    const next = song.scenes[(at + direction + song.scenes.length) % song.scenes.length];
    setScene(next);
  };
  const openCreate = (kind: ModalKind) => { setInputName(""); setModalKind(kind); };
  const createItem = () => {
    const name = inputName.trim(); if (!name) return;
    if (modalKind === "performance") {
      const id = `perf-${Date.now()}`; const songId = `song-${Date.now()}`; const sceneId = `scene-${Date.now()}`;
      const fresh: Performance = { id, name, songs: [{ id: songId, name: "Música 01", scenes: [{ id: sceneId, name: "Cena 1", bpm: state.bpm, tracks: state.tracks, masterVolume: state.masterVolume }] }] };
      setState(current => ({ ...current, performances: [...current.performances, fresh], activePerformanceId: id, activeSongId: songId, activeSceneId: sceneId })); setPage("Mixer");
    } else if (modalKind === "song" && perf) {
      const id = `song-${Date.now()}`; const sceneId = `scene-${Date.now()}`;
      const fresh = { id, name, scenes: [{ id: sceneId, name: "Cena 1", bpm: state.bpm, tracks: state.tracks, masterVolume: state.masterVolume }] };
      setState(current => ({ ...current, performances: current.performances.map(p => p.id === perf.id ? { ...p, songs: [...p.songs, fresh] } : p), activeSongId: id, activeSceneId: sceneId }));
    } else if (modalKind === "scene" && perf && song) {
      const id = `scene-${Date.now()}`; const fresh: Scene = { id, name, bpm: state.bpm, tracks: state.tracks.map(t => ({ ...t, eq: { ...t.eq }, fx: { ...t.fx } })), masterVolume: state.masterVolume };
      setState(current => ({ ...current, performances: current.performances.map(p => p.id !== perf.id ? p : { ...p, songs: p.songs.map(s => s.id === song.id ? { ...s, scenes: [...s.scenes, fresh] } : s) }), activeSceneId: id }));
    }
    setModalKind(null); setNotice("Salvo nesta sessão");
  };
  const activatePerformance = (item: Performance) => {
    const firstSong = item.songs[0]; const firstScene = firstSong?.scenes[0];
    setState(current => ({ ...current, activePerformanceId: item.id, activeSongId: firstSong?.id ?? "", activeSceneId: firstScene?.id ?? "", tracks: firstScene?.tracks ?? current.tracks, bpm: firstScene?.bpm ?? current.bpm })); setPage("Mixer");
  };
  const adjustBpm = (by: number) => patch({ bpm: Math.max(40, Math.min(240, state.bpm + by)) });
  const tracksWidth = width >= 1100 ? Math.max(width - 36, compactStrip * 10 + 90) : compactStrip * 10 + 120;

  if (!ready) return <View style={styles.loading}><ActivityIndicator size="large" color={C.violet} /><Text style={styles.loadingText}>Abrindo sessão do TinPlayer…</Text></View>;

  return <View style={styles.app}>
    <StatusBar barStyle="light-content" />
    <View style={styles.topbar}>
      <View style={styles.brand}><View style={styles.brandMark}><Ionicons name="musical-notes" size={24} color={C.violet} /></View><Text style={styles.brandTin}>Tin</Text><Text style={styles.brandPlayer}>Player</Text></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.navScroll}>{PAGES.map(item => <Pressable key={item.name} onPress={() => setPage(item.name)} style={[styles.navItem, page === item.name && styles.navItemActive]}><Ionicons name={item.icon} size={19} color={page === item.name ? "white" : C.muted} /><Text style={[styles.navText, page === item.name && styles.navTextActive]}>{item.name}</Text></Pressable>)}</ScrollView>
      <View style={styles.liveBadge}><View style={styles.onlineDot} /><Text style={styles.liveText}>SESSÃO LOCAL</Text></View>
    </View>
    {page === "Mixer" ? <>
      <ScrollView style={styles.mainScroll} contentContainerStyle={styles.mainContent}>
        <View style={[styles.performanceRow, width < 820 && { flexWrap: "wrap" }]}>
          <View style={[styles.performanceCard, width < 820 && { width: "100%", minHeight: 88 }]}><View style={styles.cardAccent} /><Text style={styles.eyebrow}>PERFORMANCE ATUAL</Text><Text numberOfLines={1} style={styles.performanceName}>{perf?.name ?? "Sem performance"}</Text><Text style={styles.subline}><Ionicons name="musical-note" size={13} color={C.muted} /> {scene?.name ?? "Cena 1"} · {song?.name ?? "Música"} · BPM {state.bpm}</Text></View>
          <View style={[styles.songCard, width < 820 && { width: "100%", minHeight: 62 }]}><IconButton icon="chevron-back" onPress={() => cycleScene(-1)} /><View style={styles.songText}><Text style={styles.songTitle}>{String(Math.max(1, (song?.scenes.findIndex(s => s.id === state.activeSceneId) ?? 0) + 1)).padStart(2, "0")} — {scene?.name ?? "Cena"}</Text><Text numberOfLines={1} style={styles.songSubtitle}>{state.tracks.filter(t => !t.muted).slice(0, 3).map(t => t.instrument).join(" + ")}</Text></View><IconButton icon="chevron-forward" onPress={() => cycleScene(1)} /></View>
          <View style={[styles.liveControls, width < 820 && { width: "100%", minHeight: 56, justifyContent: "flex-end" }]}><View style={styles.vizCard}><View style={styles.wave}><View style={styles.waveBar1} /><View style={styles.waveBar2} /><View style={styles.waveBar3} /><View style={styles.waveBar4} /><View style={styles.waveBar5} /><View style={styles.waveBar6} /><View style={styles.waveBar7} /></View><Text style={styles.vizText}>{Platform.OS === "web" ? "PREVIEW · WEB AUDIO" : `ANDROID · ${engineStatus}`}</Text></View><Pressable onPress={() => { void playTestTone(); }} style={styles.playHero}><Ionicons name="volume-high" size={24} color="white" /><Text style={styles.playLabel}>TESTAR SOM</Text></Pressable><Pressable onPress={() => setState(s => ({ ...s, isPlaying: !s.isPlaying }))} style={[styles.loopButton, state.isPlaying && styles.activeButton]}><Ionicons name={state.isPlaying ? "pause" : "repeat"} size={22} color="white" /><Text style={styles.playLabel}>{state.isPlaying ? "PAUSAR" : "LOOP"}</Text></Pressable></View>
        </View>
        <View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>MIXER AO VIVO</Text><Text style={styles.sectionHint}>10 pistas · toque nos controles para ajustar</Text></View><View style={styles.headerActions}><Pressable onPress={saveCurrentScene} style={styles.smallAction}><Ionicons name="save-outline" size={15} color={C.text} /><Text style={styles.smallActionText}>Salvar cena</Text></Pressable><Pressable onPress={() => setState(s => ({ ...s, tracks: s.tracks.map(t => ({ ...t, muted: false, solo: false })) }))} style={styles.smallAction}><Ionicons name="volume-high-outline" size={15} color={C.text} /><Text style={styles.smallActionText}>Desmutar</Text></Pressable></View></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.stripsRow, { minWidth: tracksWidth }]}>{state.tracks.map((track, index) => <ChannelStrip key={track.id} track={track} index={index} width={compactStrip} onChange={changes => updateTrack(track.id, changes)} onEdit={() => { setEditingTrack(track); }} />)}</ScrollView>
        <View style={styles.helpPanel}><Ionicons name="information-circle-outline" size={18} color="#B98CFF" /><Text style={styles.helpText}>{Platform.OS === "web" ? "O botão TESTAR SOM toca um tom de teste no navegador. Isso permite testar o Preview lateral sem instalar; não verifica o motor Android, MIDI, SoundFonts ou latência." : "O módulo Android inicial usa AudioTrack e MIDI USB para teste de integração. A saída não é FluidSynth/Oboe, e suporte de palco/latência ainda precisa ser validado."}</Text></View>
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.transport}>
        <Pressable onPress={() => setPage("Mixer")} style={[styles.transportTab, styles.transportTabActive]}><Ionicons name="grid" size={17} color="white" /><Text style={styles.transportTextActive}>Mixer</Text></Pressable>
        <Pressable onPress={() => setPage("Cenas")} style={styles.transportTab}><Ionicons name="albums" size={17} color={C.muted} /><Text style={styles.transportText}>Cenas</Text></Pressable>
        <Pressable onPress={() => setPage("Performances")} style={styles.transportTab}><Ionicons name="star" size={17} color={C.muted} /><Text style={styles.transportText}>Performances</Text></Pressable>
        <View style={styles.transportSpacer} />
        <IconButton icon="play-skip-back" onPress={() => cycleScene(-1)} compact />
        <Pressable onPress={() => setState(s => ({ ...s, isPlaying: !s.isPlaying }))} style={[styles.transportPlay, state.isPlaying && styles.transportPlayActive]}><Ionicons name={state.isPlaying ? "pause" : "play"} size={21} color="white" /></Pressable>
        <IconButton icon="play-skip-forward" onPress={() => cycleScene(1)} compact />
        <View style={styles.bpmBox}><Text style={styles.bpmLabel}>BPM</Text><Pressable onPress={() => adjustBpm(-1)}><Text style={styles.bpmStep}>−</Text></Pressable><Text style={styles.bpmValue}>{state.bpm}</Text><Pressable onPress={() => adjustBpm(1)}><Text style={styles.bpmStep}>+</Text></Pressable></View>
        <View style={styles.masterBox}><Ionicons name="volume-high" size={18} color="white" /><Pressable onPress={() => patch({ masterVolume: clamp(state.masterVolume - 4) })} style={styles.masterStep}><Text style={styles.masterStepText}>−</Text></Pressable><View style={styles.masterTrack}><View style={[styles.masterFill, { width: `${state.masterVolume}%` }]} /></View><Pressable onPress={() => patch({ masterVolume: clamp(state.masterVolume + 4) })} style={styles.masterStep}><Text style={styles.masterStepText}>+</Text></Pressable></View>
      </ScrollView>
    </> : <ScrollView style={styles.pageScroll} contentContainerStyle={styles.pageContent}>
      {page === "Cenas" && <>
        <PageHeading title="Cenas" subtitle={`${perf?.name ?? "Performance"} · ${song?.name ?? "Música"}`} action="Nova cena" onAction={() => openCreate("scene")} />
        <View style={styles.songSelector}><Text style={styles.selectorLabel}>MÚSICA ATUAL</Text><Text style={styles.songSelectorTitle}>{song?.name ?? "Sem música"}</Text><Pressable onPress={() => openCreate("song")}><Text style={styles.linkText}>+ Nova música</Text></Pressable></View>
        {song?.scenes.map((item, idx) => <Pressable key={item.id} onPress={() => { setScene(item); setPage("Mixer"); }} style={[styles.listCard, item.id === state.activeSceneId && styles.listCardActive]}><View style={[styles.sceneNumber, { backgroundColor: item.id === state.activeSceneId ? C.violet : C.panel2 }]}><Text style={styles.sceneNumberText}>{String(idx + 1).padStart(2, "0")}</Text></View><View style={styles.listText}><Text style={styles.listTitle}>{item.name}</Text><Text style={styles.listSub}>{item.tracks.filter(t => !t.muted).slice(0, 3).map(t => t.instrument).join(" · ")} · {item.bpm} BPM</Text></View><Ionicons name={item.id === state.activeSceneId ? "checkmark-circle" : "chevron-forward"} size={21} color={item.id === state.activeSceneId ? C.green : C.muted} /></Pressable>)}
      </>}
      {page === "Performances" && <>
        <PageHeading title="Performances" subtitle="Organize músicas e cenas para cada apresentação" action="Nova performance" onAction={() => openCreate("performance")} />
        {state.performances.map(item => <Pressable key={item.id} onPress={() => activatePerformance(item)} style={[styles.performanceListCard, item.id === state.activePerformanceId && styles.listCardActive]}><View style={styles.performanceIcon}><Ionicons name="star" size={21} color={C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>{item.name}</Text><Text style={styles.listSub}>{item.songs.length} música(s) · {item.songs.reduce((n, s) => n + s.scenes.length, 0)} cena(s)</Text></View><Ionicons name={item.id === state.activePerformanceId ? "checkmark-circle" : "chevron-forward"} size={21} color={item.id === state.activePerformanceId ? C.green : C.muted} /></Pressable>)}
        <Pressable onPress={() => openCreate("song")} style={styles.outlineAction}><Ionicons name="add-circle-outline" size={18} color={C.violet} /><Text style={styles.linkText}>Adicionar música à performance atual</Text></Pressable>
      </>}
      {page === "Biblioteca" && <>
        <PageHeading title="Biblioteca" subtitle="Instrumentos de exemplo e bancos locais" action="Importar SF2/SF3" onAction={() => { void importSoundFont(); }} />
        <View style={styles.libraryBanner}><Ionicons name="folder-open" size={22} color="#C8A5FF" /><View style={{ flex: 1 }}><Text style={styles.libraryBannerTitle}>Biblioteca do dispositivo</Text><Text style={styles.libraryBannerSub}>SF2/SF3 selecionado pelo Android e copiado para o armazenamento privado do app; nenhum arquivo é enviado à nuvem.</Text></View></View>
        <View style={styles.filterRow}>{["Todos", "Teclas", "Strings", "Synth", "Bateria"].map(f => <Pressable onPress={() => setLibraryFilter(f)} key={f} style={[styles.filterChip, libraryFilter === f && styles.filterChipActive]}><Text style={[styles.filterText, libraryFilter === f && { color: "white" }]}>{f}</Text></Pressable>)}</View>
        <View style={styles.instrumentGrid}>{INSTRUMENTS.filter((_, i) => libraryFilter === "Todos" || (libraryFilter === "Teclas" && [0, 9].includes(i)) || (libraryFilter === "Strings" && i === 1) || (libraryFilter === "Synth" && [2, 7].includes(i)) || (libraryFilter === "Bateria" && i === 5)).map((name, i) => <Pressable key={name} onPress={() => { const next = state.tracks.map((t, ti) => ti === 0 ? { ...t, instrument: name } : t); patch({ tracks: next }); setNotice(`${name} selecionado na Pista 1`); }} style={styles.instrumentCard}><View style={styles.libraryGlyph}><Ionicons name={i === 5 ? "musical-notes" : "musical-note"} size={23} color={C.violet} /></View><Text style={styles.libraryInstrument}>{name}</Text><Text style={styles.instrumentFormat}>Instrumento demonstrativo</Text></Pressable>)}</View>
      </>}
      {page === "Configurações" && <>
        <PageHeading title="Configurações" subtitle="Estado dos módulos e preferências locais" />
        <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="hardware-chip-outline" size={21} color={C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>Motor de áudio Android</Text><Text style={styles.listSub}>{Platform.OS === "web" ? "Preview: tom via Web Audio; APK próprio exigido para AudioTrack" : engineStatus === "não iniciado" ? "Protótipo AudioTrack · sem SoundFont/Oboe" : engineStatus}</Text></View><Pressable onPress={() => { void playTestTone(); }} style={styles.filterChip}><Text style={styles.filterText}>TESTAR</Text></Pressable></View>
        <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="git-network-outline" size={21} color={C.violet} /></View><View style={styles.listText}><Text style={styles.listTitle}>Controladores MIDI</Text><Text style={styles.listSub}>{Platform.OS === "web" ? "MIDI físico exige APK Android" : `${midiCount} mensagem(ns) recebida(s) · ${connectedMidiId === null ? "desconectado" : "conectado"}`}</Text></View><Pressable onPress={() => { void scanMidi(); }} style={styles.filterChip}><Text style={styles.filterText}>{scanningMidi ? "BUSCANDO" : "BUSCAR"}</Text></Pressable></View>
        {midiDevices.map(device => <View key={device.id} style={styles.listCard}><View style={styles.listText}><Text style={styles.listTitle}>{device.name}</Text><Text style={styles.listSub}>{device.manufacturer} {device.product} · {device.outputPorts} saída(s) MIDI no teclado</Text></View>{connectedMidiId === device.id ? <Pressable onPress={disconnectMidi} style={styles.pendingPill}><Text style={styles.pendingText}>DESCONECTAR</Text></Pressable> : <Pressable disabled={connectingMidiId !== null} onPress={() => { void connectMidi(device); }} style={styles.confirmButton}><Text style={styles.confirmText}>{connectingMidiId === device.id ? "ABRINDO…" : "CONECTAR"}</Text></Pressable>}</View>)}
        <View style={styles.settingCard}><View style={styles.settingIcon}><Ionicons name="save-outline" size={21} color={C.green} /></View><View style={styles.listText}><Text style={styles.listTitle}>Sessão e cenas</Text><Text style={styles.listSub}>Salvas localmente neste dispositivo</Text></View><View style={styles.readyPill}><Text style={styles.readyText}>ATIVO</Text></View></View>
        <Pressable onPress={() => { setState(createDefaultState()); setNotice("Sessão de demonstração restaurada"); }} style={styles.outlineAction}><Ionicons name="refresh" size={18} color={C.violet} /><Text style={styles.linkText}>Restaurar sessão demonstrativa</Text></Pressable>
        <Text style={styles.disclaimer}>Projeto pessoal, sem publicação em lojas. Áudio/MIDI de palco só estará pronto após integração nativa e teste no dispositivo físico.</Text>
      </>}
    </ScrollView>}
    {notice ? <View style={styles.toast}><Ionicons name="information-circle" size={18} color="white" /><Text style={styles.toastText}>{notice}</Text></View> : null}
    <Modal visible={!!modalKind} transparent animationType="fade" onRequestClose={() => setModalKind(null)}><View style={styles.modalShade}><View style={styles.modalCard}><Text style={styles.modalTitle}>{modalKind === "performance" ? "Nova performance" : modalKind === "song" ? "Nova música" : "Nova cena"}</Text><TextInput value={inputName} onChangeText={setInputName} placeholder="Digite um nome" placeholderTextColor="#777C8B" autoFocus style={styles.nameInput} returnKeyType="done" onSubmitEditing={createItem} /><View style={styles.modalActions}><Pressable onPress={() => setModalKind(null)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancelar</Text></Pressable><Pressable onPress={createItem} style={styles.confirmButton}><Text style={styles.confirmText}>Criar</Text></Pressable></View></View></View></Modal>
    <Modal visible={!!editingTrack} transparent animationType="slide" onRequestClose={() => setEditingTrack(null)}><View style={styles.modalShade}><View style={styles.modalCard}><Text style={styles.modalTitle}>Editar pista</Text><TextInput value={editingTrack?.name ?? ""} onChangeText={v => setEditingTrack(current => current ? { ...current, name: v } : current)} placeholder="Nome da pista" placeholderTextColor="#777C8B" style={styles.nameInput} /><Text style={styles.selectorLabel}>INSTRUMENTO (DEMO)</Text><View style={styles.instrumentPick}>{INSTRUMENTS.map(name => <Pressable key={name} onPress={() => setEditingTrack(current => current ? { ...current, instrument: name } : current)} style={[styles.filterChip, editingTrack?.instrument === name && styles.filterChipActive]}><Text style={[styles.filterText, editingTrack?.instrument === name && { color: "white" }]}>{name}</Text></Pressable>)}</View><View style={styles.modalActions}><Pressable onPress={() => setEditingTrack(null)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancelar</Text></Pressable><Pressable onPress={() => { if (editingTrack) updateTrack(editingTrack.id, { name: editingTrack.name, instrument: editingTrack.instrument }); setEditingTrack(null); }} style={styles.confirmButton}><Text style={styles.confirmText}>Aplicar</Text></Pressable></View></View></View></Modal>
  </View>;
}

function PageHeading({ title, subtitle, action, onAction }: { title: string; subtitle: string; action?: string; onAction?: () => void }) {
  return <View style={styles.pageHeading}><View style={{ flex: 1 }}><Text style={styles.pageTitle}>{title}</Text><Text style={styles.pageSubtitle}>{subtitle}</Text></View>{action ? <Pressable onPress={onAction} style={styles.primaryAction}><Ionicons name="add" size={17} color="white" /><Text style={styles.primaryActionText}>{action}</Text></Pressable> : null}</View>;
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: C.bg }, loading: { flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", gap: 14 }, loadingText: { color: C.muted, fontSize: 14 },
  topbar: { minHeight: 64, borderBottomColor: C.violet, borderBottomWidth: 2, flexDirection: "row", alignItems: "center", paddingHorizontal: 15, backgroundColor: "#101116" },
  brand: { flexDirection: "row", alignItems: "center", paddingRight: 15, marginRight: 12, borderRightWidth: 1, borderRightColor: C.line }, brandMark: { marginRight: 5 }, brandTin: { color: C.violet, fontWeight: "900", fontSize: 21 }, brandPlayer: { color: C.text, fontWeight: "900", fontSize: 21 },
  navScroll: { alignItems: "center", gap: 5 }, navItem: { minWidth: 80, height: 58, alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 8, borderBottomWidth: 3, borderBottomColor: "transparent" }, navItemActive: { backgroundColor: "#281546", borderBottomColor: C.violet }, navText: { fontSize: 10, color: C.muted, fontWeight: "700" }, navTextActive: { color: "white" },
  liveBadge: { flexDirection: "row", alignItems: "center", gap: 5, marginLeft: "auto", paddingLeft: 7 }, onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.green }, liveText: { fontSize: 8, color: C.muted, fontWeight: "800" },
  mainScroll: { flex: 1 }, mainContent: { padding: 13, paddingBottom: 15 }, performanceRow: { flexDirection: "row", gap: 10, alignItems: "stretch", marginBottom: 15 }, performanceCard: { width: 225, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 12, padding: 12, paddingLeft: 18, justifyContent: "center", overflow: "hidden" }, cardAccent: { position: "absolute", left: 0, top: 0, bottom: 0, width: 5, backgroundColor: C.violet }, eyebrow: { color: C.muted, fontSize: 10, fontWeight: "800", letterSpacing: 1 }, performanceName: { color: C.text, fontSize: 19, fontWeight: "900", marginTop: 5 }, subline: { color: C.muted, fontSize: 10, marginTop: 8 },
  songCard: { flex: 1, minWidth: 180, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: 7 }, songText: { flex: 1, alignItems: "center", paddingHorizontal: 4 }, songTitle: { color: C.text, fontSize: 14, fontWeight: "800", textAlign: "center" }, songSubtitle: { color: C.muted, fontSize: 10, marginTop: 5 },
  liveControls: { flexDirection: "row", gap: 7, alignItems: "stretch" }, vizCard: { display: "none", minWidth: 105, backgroundColor: C.panel, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 9 }, wave: { height: 35, flexDirection: "row", alignItems: "center", gap: 4 }, waveBar1: { height: 16, width: 4, backgroundColor: C.violet, borderRadius: 3 }, waveBar2: { height: 28, width: 4, backgroundColor: "#B743FF", borderRadius: 3 }, waveBar3: { height: 20, width: 4, backgroundColor: C.violet, borderRadius: 3 }, waveBar4: { height: 33, width: 4, backgroundColor: "#7C39F2", borderRadius: 3 }, waveBar5: { height: 22, width: 4, backgroundColor: C.violet, borderRadius: 3 }, waveBar6: { height: 29, width: 4, backgroundColor: "#B743FF", borderRadius: 3 }, waveBar7: { height: 12, width: 4, backgroundColor: C.violet, borderRadius: 3 }, vizText: { color: C.muted, fontSize: 7, fontWeight: "800", marginTop: 5 },
  playHero: { width: 80, alignItems: "center", justifyContent: "center", backgroundColor: C.violet2, borderRadius: 12, gap: 3 }, loopButton: { width: 67, alignItems: "center", justifyContent: "center", backgroundColor: C.panel2, borderColor: C.line, borderWidth: 1, borderRadius: 12, gap: 3 }, playLabel: { color: "white", fontSize: 9, fontWeight: "900" }, activeButton: { backgroundColor: C.violet },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 9, gap: 10 }, sectionTitle: { color: C.text, fontSize: 14, fontWeight: "900", letterSpacing: 0.6 }, sectionHint: { color: C.muted, fontSize: 10, marginTop: 3 }, headerActions: { flexDirection: "row", gap: 6 }, smallAction: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, borderRadius: 7, paddingVertical: 7, paddingHorizontal: 8 }, smallActionText: { color: C.text, fontSize: 9, fontWeight: "700" },
  stripsRow: { alignItems: "stretch", paddingBottom: 9 }, helpPanel: { marginTop: 9, padding: 10, backgroundColor: "#1A1424", borderColor: "#482A6C", borderWidth: 1, borderRadius: 9, flexDirection: "row", alignItems: "flex-start", gap: 8 }, helpText: { color: "#C4B4D7", fontSize: 10, lineHeight: 15, flex: 1 },
  transport: { minHeight: 63, backgroundColor: "#12141B", borderTopColor: C.line, borderTopWidth: 1, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 8 }, transportTab: { minWidth: 58, height: 48, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 6, borderRadius: 8 }, transportTabActive: { backgroundColor: C.violet2 }, transportText: { color: C.muted, fontSize: 8, fontWeight: "700" }, transportTextActive: { color: "white", fontSize: 8, fontWeight: "800" }, transportSpacer: { flex: 1 }, iconButton: { minWidth: 36, height: 38, backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, borderRadius: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 }, compactButton: { minWidth: 32, height: 33 }, iconLabel: { color: C.muted, fontSize: 8, marginTop: 2 }, transportPlay: { width: 48, height: 46, borderRadius: 10, backgroundColor: C.violet2, alignItems: "center", justifyContent: "center" }, transportPlayActive: { backgroundColor: C.red },
  bpmBox: { flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8, height: 42 }, bpmLabel: { color: C.muted, fontSize: 9, fontWeight: "800" }, bpmValue: { color: C.text, fontSize: 15, fontWeight: "900", minWidth: 29, textAlign: "center" }, bpmStep: { color: "white", fontSize: 18, fontWeight: "700", paddingHorizontal: 4 }, masterBox: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8, height: 42, minWidth: 135 }, masterStep: { paddingHorizontal: 3 }, masterStepText: { color: C.muted, fontSize: 16 }, masterTrack: { height: 7, flex: 1, backgroundColor: "#404451", borderRadius: 6, overflow: "hidden" }, masterFill: { height: 7, backgroundColor: C.violet, borderRadius: 6 },
  pageScroll: { flex: 1 }, pageContent: { padding: 18, maxWidth: 900, width: "100%", alignSelf: "center", paddingBottom: 40 }, pageHeading: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 19, marginTop: 7 }, pageTitle: { color: C.text, fontSize: 25, fontWeight: "900" }, pageSubtitle: { color: C.muted, fontSize: 12, marginTop: 4 }, primaryAction: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: C.violet2, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 9 }, primaryActionText: { color: "white", fontSize: 11, fontWeight: "800" },
  songSelector: { padding: 15, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 12, marginBottom: 12 }, selectorLabel: { color: C.muted, fontSize: 9, fontWeight: "900", letterSpacing: 1 }, songSelectorTitle: { color: C.text, fontSize: 16, fontWeight: "800", marginVertical: 5 }, linkText: { color: "#C69CFF", fontSize: 11, fontWeight: "700" }, listCard: { minHeight: 65, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 11, padding: 11, marginBottom: 8 }, listCardActive: { borderColor: C.violet, borderWidth: 1.5 }, sceneNumber: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" }, sceneNumberText: { color: "white", fontWeight: "900", fontSize: 14 }, listText: { flex: 1 }, listTitle: { color: C.text, fontSize: 13, fontWeight: "800" }, listSub: { color: C.muted, fontSize: 10, marginTop: 4 }, performanceListCard: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: 13, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 11, padding: 13, marginBottom: 9 }, performanceIcon: { width: 42, height: 42, borderRadius: 11, backgroundColor: "#2A1B3C", alignItems: "center", justifyContent: "center" }, outlineAction: { borderWidth: 1, borderColor: "#69469B", borderRadius: 10, padding: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 8 },
  libraryBanner: { flexDirection: "row", gap: 11, alignItems: "center", backgroundColor: "#211931", borderWidth: 1, borderColor: "#4C3269", borderRadius: 12, padding: 14, marginBottom: 13 }, libraryBannerTitle: { color: C.text, fontWeight: "800", fontSize: 13 }, libraryBannerSub: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 4 }, filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 12 }, filterChip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 20, backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line }, filterChipActive: { backgroundColor: C.violet2, borderColor: C.violet }, filterText: { color: C.muted, fontSize: 10, fontWeight: "700" }, instrumentGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 }, instrumentCard: { width: 145, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 12, padding: 12 }, libraryGlyph: { width: 40, height: 37, alignItems: "center", justifyContent: "center", backgroundColor: "#281A3B", borderRadius: 8, marginBottom: 7 }, libraryInstrument: { color: C.text, fontWeight: "800", fontSize: 11 }, instrumentFormat: { color: C.muted, fontSize: 9, marginTop: 4 },
  settingCard: { minHeight: 70, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 11, padding: 13, marginBottom: 9 }, settingIcon: { width: 40, height: 40, backgroundColor: "#281A3B", borderRadius: 10, alignItems: "center", justifyContent: "center" }, pendingPill: { backgroundColor: "#34291A", borderRadius: 20, padding: 7 }, pendingText: { color: "#FFC56F", fontSize: 8, fontWeight: "900" }, readyPill: { backgroundColor: "#142D25", borderRadius: 20, padding: 7 }, readyText: { color: C.green, fontSize: 8, fontWeight: "900" }, disclaimer: { color: C.muted, fontSize: 10, lineHeight: 16, marginTop: 18 },
  toast: { position: "absolute", bottom: 75, alignSelf: "center", maxWidth: "90%", flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#37313F", paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: "#6A5880" }, toastText: { color: "white", fontSize: 11, fontWeight: "700" }, modalShade: { flex: 1, backgroundColor: "#000B", justifyContent: "center", alignItems: "center", padding: 18 }, modalCard: { width: "100%", maxWidth: 420, backgroundColor: "#1A1C25", borderColor: C.line, borderWidth: 1, borderRadius: 16, padding: 19 }, modalTitle: { color: C.text, fontSize: 18, fontWeight: "900", marginBottom: 12 }, nameInput: { height: 46, color: C.text, backgroundColor: C.bg, borderColor: C.line, borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, marginBottom: 15 }, modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 12 }, cancelButton: { paddingVertical: 10, paddingHorizontal: 13, backgroundColor: C.panel2, borderRadius: 8 }, cancelText: { color: C.muted, fontWeight: "700", fontSize: 11 }, confirmButton: { paddingVertical: 10, paddingHorizontal: 17, backgroundColor: C.violet2, borderRadius: 8 }, confirmText: { color: "white", fontWeight: "800", fontSize: 11 }, instrumentPick: { flexDirection: "row", flexWrap: "wrap", gap: 6, maxHeight: 160 },
});
