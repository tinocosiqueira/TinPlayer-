import { useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Track } from "@/lib/tinplayer/model";

const colors = { bg: "#111319", panel: "#191C25", line: "#303442", muted: "#A8ADBD", text: "#F6F5FA", purple: "#9D4DFF", green: "#22D68A" };

type Props = {
  track: Track;
  index: number;
  width: number;
  onChange: (patch: Partial<Track>) => void;
  onEdit: () => void;
  onMidiEdit: () => void;
  onSoundFont: () => void;
  midiActivity?: boolean;
  onMove?: (direction: number) => void;
  onRemove?: () => void;
  canRemove?: boolean;
  compact?: boolean;
  sideBySide?: boolean;
};

export function ChannelStrip({ track, index, width, onChange, onEdit, onMidiEdit, onSoundFont, midiActivity = false, onMove, onRemove, canRemove = true, compact = false, sideBySide = false }: Props) {
  const [fxOpen, setFxOpen] = useState(false);
  const [faderHeight, setFaderHeight] = useState(0);
  const dragStartVolume = useRef(track.volume);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const adjust = (key: "volume" | "pan", amount: number) => onChange({ [key]: Math.max(key === "pan" ? -100 : 0, Math.min(100, track[key] + amount)) });
  const volumeResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dy) > 1,
    onPanResponderGrant: event => {
      const ratio = 1 - event.nativeEvent.locationY / Math.max(1, faderHeight);
      dragStartVolume.current = Math.round(Math.max(0, Math.min(100, ratio * 100)));
      onChangeRef.current({ volume: dragStartVolume.current });
    },
    onPanResponderMove: (_event, gesture) => onChangeRef.current({ volume: Math.round(Math.max(0, Math.min(100, dragStartVolume.current - gesture.dy / Math.max(1, faderHeight) * 100))) }),
  }), [faderHeight]);
  return (
      <View style={[styles.strip, compact && styles.stripCompact, { width, borderColor: track.solo ? track.color : colors.line }, track.solo && styles.soloGlow]}>
      <Pressable onPress={onEdit} style={[styles.head, compact && styles.headCompact, { backgroundColor: track.color }]}><View style={{ flexDirection: "row", alignItems: "center", gap: compact ? 4 : 8 }}><Pressable onPress={() => onMove?.(-1)} hitSlop={8}><Text style={[styles.headText, compact && styles.headTextCompact]}>‹</Text></Pressable><Text style={[styles.headText, compact && styles.headTextCompact]}>P{index + 1}</Text><Pressable onPress={() => onMove?.(1)} hitSlop={8}><Text style={[styles.headText, compact && styles.headTextCompact]}>›</Text></Pressable>{onRemove && <Pressable disabled={!canRemove} onPress={event => { event.stopPropagation(); onRemove(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Excluir pista ${index + 1}`}><Ionicons name="trash-outline" size={compact ? 11 : 14} color={canRemove ? "white" : "#FFFFFF66"} /></Pressable>}</View></Pressable>
      {sideBySide ? <>
        <View style={styles.sideLayout}>
          <View style={styles.sideControls}>
            <Pressable onPress={onEdit} style={styles.sideInstrument}><Text numberOfLines={1} style={styles.sideInstrumentText}>{track.instrument}</Text><Text numberOfLines={1} style={styles.sideTrackName}>{track.name}</Text></Pressable>
            <Pressable onPress={onSoundFont} style={styles.sideSoundFont} accessibilityLabel={`Selecionar SoundFont para ${track.name}`}><Ionicons name="folder-open-outline" size={14} color="#D4B6FF" /><Text numberOfLines={1} style={styles.sideActionText}>{track.soundFontName ?? "Escolher SF2/SF3"}</Text></Pressable>
            <Pressable onPress={onMidiEdit} style={styles.sideMidi} accessibilityLabel={`Configurar MIDI da ${track.name}`}><View style={[styles.midiDot, { backgroundColor: midiActivity ? colors.green : track.midiEnabled ? "#7B5DA5" : "#5B5D66" }]} /><Text numberOfLines={1} style={styles.sideActionText}>{track.midiEnabled ? `CH ${track.midiChannel} · ${track.octaveShift >= 0 ? "+" : ""}${track.octaveShift} oit` : "MIDI OFF"}</Text><Ionicons name="options-outline" size={17} color="#D4B6FF" /></Pressable>
            <View style={styles.sidePanRow}><Text style={styles.sideLabel}>PAN</Text><Pressable onPress={() => adjust("pan", -10)} style={styles.sidePanButton}><Text style={styles.panButton}>L</Text></Pressable><Text style={styles.panText}>{track.pan === 0 ? "C" : track.pan < 0 ? `L${Math.abs(track.pan)}` : `R${track.pan}`}</Text><Pressable onPress={() => adjust("pan", 10)} style={styles.sidePanButton}><Text style={styles.panButton}>R</Text></Pressable></View>
            <View style={styles.sideButtonRow}><Pressable onPress={() => onChange({ solo: !track.solo })} style={[styles.sideToggle, track.solo && styles.activeControl]} accessibilityLabel="Solo"><Ionicons name="headset" size={17} color={track.solo ? "white" : colors.muted} /><Text style={styles.sideToggleText}>SOLO</Text></Pressable><Pressable onPress={() => onChange({ muted: !track.muted })} style={[styles.sideToggle, track.muted && styles.mutedControl]} accessibilityLabel="Mute"><Text style={[styles.muteText, { fontSize: 14 }, track.muted && styles.activeText]}>M</Text><Text style={styles.sideToggleText}>MUTE</Text></Pressable></View>
            <Pressable onPress={() => setFxOpen(!fxOpen)} style={styles.sideFxButton}><Text style={styles.fxLabel}>FX</Text><Text style={styles.fxValue}>D {track.fx.delay} · R {track.fx.reverb}</Text><Ionicons name={fxOpen ? "chevron-up" : "chevron-down"} size={15} color={colors.muted} /></Pressable>
          </View>
          <View style={styles.sideVolume}>
            <Text style={styles.sideLabel}>VOL</Text>
            <Pressable onPress={() => adjust("volume", 5)} hitSlop={8} accessibilityLabel="Aumentar volume"><Ionicons name="add" size={18} color={colors.muted} /></Pressable>
            <View onLayout={event => setFaderHeight(event.nativeEvent.layout.height)} {...volumeResponder.panHandlers} style={styles.sideFaderRail} accessibilityRole="adjustable" accessibilityLabel={`Volume da pista ${index + 1}: ${track.volume} por cento`}>
              <View style={[styles.volumeFaderFill, { height: `${track.volume}%`, backgroundColor: track.muted ? "#4A4D58" : track.color }]} /><View style={[styles.volumeFaderThumb, { bottom: `${track.volume}%`, borderColor: track.color }]} />
            </View>
            <Pressable onPress={() => adjust("volume", -5)} hitSlop={8} accessibilityLabel="Diminuir volume"><Ionicons name="remove" size={18} color={colors.muted} /></Pressable>
            <Text style={styles.sideVolumeValue}>{track.volume}</Text>
          </View>
        </View>
        {fxOpen && <View style={styles.fxPanel}><View style={styles.fxLine}><Text style={styles.fxLabel}>DELAY</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, delay: Math.max(0, track.fx.delay - 5) } })}><Text style={styles.step}>−</Text></Pressable><Text style={styles.fxValue}>{track.fx.delay}</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, delay: Math.min(100, track.fx.delay + 5) } })}><Text style={styles.step}>+</Text></Pressable></View><View style={styles.fxLine}><Text style={styles.fxLabel}>REVERB</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, reverb: Math.max(0, track.fx.reverb - 5) } })}><Text style={styles.step}>−</Text></Pressable><Text style={styles.fxValue}>{track.fx.reverb}</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, reverb: Math.min(100, track.fx.reverb + 5) } })}><Text style={styles.step}>+</Text></Pressable></View></View>}
      </> : <>
      <Pressable onPress={onEdit} style={[styles.instrumentBox, compact && styles.instrumentBoxCompact]}>
        <Text numberOfLines={1} style={[styles.instrument, compact && styles.instrumentCompact]}>{track.instrument}</Text>
        <Text numberOfLines={1} style={[styles.trackName, compact && styles.trackNameCompact]}>{track.name}</Text>
      </Pressable>
      <Pressable onPress={onSoundFont} style={[styles.sfButton, compact && styles.sfButtonCompact]} accessibilityLabel={`Selecionar SoundFont para ${track.name}`}>
        <Ionicons name="folder-open-outline" size={compact ? 10 : 13} color="#D4B6FF" />
        <Text numberOfLines={1} style={[styles.sfText, compact && styles.sfTextCompact]}>{track.soundFontName ?? "Escolher SF2/SF3"}</Text>
      </Pressable>
      <View style={[styles.midiBadge, compact && styles.midiBadgeCompact]}>
        <View style={[styles.midiDot, { backgroundColor: midiActivity ? colors.green : track.midiEnabled ? "#7B5DA5" : "#5B5D66" }]} />
        <Text numberOfLines={1} style={[styles.midiText, compact && styles.midiTextCompact]}>{track.midiEnabled ? `CH ${track.midiChannel} · ${track.octaveShift >= 0 ? "+" : ""}${track.octaveShift} oit` : "MIDI OFF"}</Text>
        <Pressable onPress={onMidiEdit} hitSlop={6}><Ionicons name="options-outline" size={compact ? 12 : 15} color="#D4B6FF" /></Pressable>
      </View>
      {!compact && <Pressable onPress={() => adjust("volume", 5)} onLongPress={() => onChange({ volume: 0 })} style={styles.meterTrack} accessibilityLabel={`Aumentar volume; toque longo para silenciar`}>
        <View style={[styles.meterFill, { width: `${track.volume}%`, backgroundColor: track.muted ? "#4A4D58" : colors.green }]} />
      </Pressable>}
      {compact ? (
        <View style={styles.volumeFaderCompact}>
          <Pressable onPress={() => adjust("volume", 5)} hitSlop={6} accessibilityLabel="Aumentar volume"><Ionicons name="add" size={12} color={colors.muted} /></Pressable>
          <Pressable
            onLayout={event => setFaderHeight(event.nativeEvent.layout.height)}
            {...volumeResponder.panHandlers}
            onLongPress={() => onChange({ volume: 0 })}
            style={styles.volumeFaderRail}
            accessibilityRole="adjustable"
            accessibilityLabel={`Volume da pista ${index + 1}: ${track.volume} por cento`}
          >
            <View style={[styles.volumeFaderFill, { height: `${track.volume}%`, backgroundColor: track.muted ? "#4A4D58" : track.color }]} />
            <View style={[styles.volumeFaderThumb, { bottom: `${track.volume}%`, borderColor: track.color }]} />
          </Pressable>
          <Pressable onPress={() => adjust("volume", -5)} hitSlop={6} accessibilityLabel="Diminuir volume"><Ionicons name="remove" size={12} color={colors.muted} /></Pressable>
        </View>
      ) : (
          <View style={styles.faderRow}>
            <Pressable onPress={() => adjust("volume", -5)} style={styles.faderButton}><Ionicons name="remove" size={17} color={colors.muted} /></Pressable>
          <View onLayout={event => setFaderHeight(event.nativeEvent.layout.height)} {...volumeResponder.panHandlers} style={styles.faderRail} accessibilityRole="adjustable" accessibilityLabel={`Volume da pista ${index + 1}: ${track.volume} por cento`}><View style={[styles.faderFill, { height: `${track.volume}%`, backgroundColor: track.color }]} /><View style={[styles.faderCap, { bottom: `${Math.max(0, Math.min(94, track.volume - 3))}%`, borderColor: track.color }]} /></View>
            <Pressable onPress={() => adjust("volume", 5)} style={styles.faderButton}><Ionicons name="add" size={17} color={colors.muted} /></Pressable>
          </View>
      )}
      <View style={[styles.panRow, compact && styles.panRowCompact]}>
        {compact && <Text style={styles.panLabelCompact}>PAN</Text>}
        <Pressable onPress={() => adjust("pan", -10)}><Text style={styles.panButton}>L</Text></Pressable>
        <Text style={styles.panText}>{track.pan === 0 ? "C" : track.pan < 0 ? `L${Math.abs(track.pan)}` : `R${track.pan}`}</Text>
        <Pressable onPress={() => adjust("pan", 10)}><Text style={styles.panButton}>R</Text></Pressable>
      </View>
      <View style={[styles.controlRow, compact && styles.controlRowCompact]}>
        <Pressable onPress={() => onChange({ solo: !track.solo })} style={[styles.controlButton, compact && styles.controlButtonCompact, track.solo && styles.activeControl]} accessibilityLabel="Solo"><Ionicons name="headset" size={compact ? 13 : 17} color={track.solo ? "#FFFFFF" : colors.muted} /></Pressable>
        <Pressable onPress={() => onChange({ muted: !track.muted })} style={[styles.controlButton, compact && styles.controlButtonCompact, track.muted && styles.mutedControl]} accessibilityLabel="Mute"><Text style={[styles.muteText, compact && styles.muteTextCompact, track.muted && styles.activeText]}>M</Text></Pressable>
      </View>
      <Pressable onPress={() => setFxOpen(!fxOpen)} style={[styles.fxButton, compact && styles.fxButtonCompact]}><Text style={[styles.fxLabel, compact && styles.fxLabelCompact]}>FX</Text><Text style={[styles.fxValue, compact && styles.fxValueCompact]}>D {track.fx.delay} · R {track.fx.reverb}</Text><Ionicons name={fxOpen ? "chevron-up" : "chevron-down"} size={compact ? 10 : 14} color={colors.muted} /></Pressable>
      {fxOpen && <View style={styles.fxPanel}>
        <View style={styles.fxLine}><Text style={styles.fxLabel}>DELAY</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, delay: Math.max(0, track.fx.delay - 5) } })}><Text style={styles.step}>−</Text></Pressable><Text style={styles.fxValue}>{track.fx.delay}</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, delay: Math.min(100, track.fx.delay + 5) } })}><Text style={styles.step}>+</Text></Pressable></View>
        <View style={styles.fxLine}><Text style={styles.fxLabel}>REVERB</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, reverb: Math.max(0, track.fx.reverb - 5) } })}><Text style={styles.step}>−</Text></Pressable><Text style={styles.fxValue}>{track.fx.reverb}</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, reverb: Math.min(100, track.fx.reverb + 5) } })}><Text style={styles.step}>+</Text></Pressable></View>
      </View>}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { backgroundColor: colors.panel, borderWidth: 1, borderRadius: 13, overflow: "hidden", marginRight: 9, paddingBottom: 9 }, stripCompact: { borderRadius: 8, marginRight: 5, paddingBottom: 2 },
  soloGlow: { borderWidth: 2, shadowColor: colors.purple, shadowOpacity: 0.5, shadowRadius: 8 },
  head: { height: 31, alignItems: "center", justifyContent: "center" }, headCompact: { height: 20 }, headText: { color: "white", fontWeight: "900", fontSize: 15 }, headTextCompact: { fontSize: 12 },
  sideLayout: { flexDirection: "row", alignItems: "stretch", flex: 1, paddingHorizontal: 5, paddingTop: 4, gap: 5, minHeight: 235 }, sideControls: { flex: 1, minWidth: 0, justifyContent: "space-between", gap: 4 }, sideVolume: { width: 35, alignItems: "center", justifyContent: "center", gap: 3, backgroundColor: "#11141D", borderRadius: 8, paddingVertical: 4 },
  sideInstrument: { minHeight: 38, alignItems: "flex-start", justifyContent: "center", paddingHorizontal: 5, borderRadius: 6, backgroundColor: "#20232D" }, sideInstrumentText: { color: colors.text, fontSize: 10, fontWeight: "800" }, sideTrackName: { color: colors.muted, fontSize: 8, marginTop: 2 },
  sideSoundFont: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 6, backgroundColor: "#282034", borderRadius: 6 }, sideMidi: { minHeight: 38, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 6, backgroundColor: "#20232D", borderRadius: 6 }, sideActionText: { color: "#D4B6FF", fontSize: 9, fontWeight: "700", flex: 1 },
  sidePanRow: { minHeight: 37, flexDirection: "row", alignItems: "center", justifyContent: "space-around", backgroundColor: "#20232D", borderRadius: 6 }, sideLabel: { color: colors.muted, fontWeight: "900", fontSize: 8 }, sidePanButton: { minWidth: 27, minHeight: 34, alignItems: "center", justifyContent: "center" },
  sideButtonRow: { flexDirection: "row", gap: 5 }, sideToggle: { flex: 1, minHeight: 39, borderRadius: 6, backgroundColor: "#252833", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4 }, sideToggleText: { color: colors.muted, fontSize: 8, fontWeight: "800" }, sideFxButton: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-around", backgroundColor: "#20232D", borderRadius: 7 },
  sideFaderRail: { flex: 1, minHeight: 110, width: 22, overflow: "hidden", position: "relative", backgroundColor: "#292C36", borderColor: "#3A3D49", borderWidth: 1, borderRadius: 12 }, sideVolumeValue: { color: colors.text, fontWeight: "900", fontSize: 9 },
  instrumentBox: { padding: 9, alignItems: "center", minHeight: 55, justifyContent: "center" }, instrumentBoxCompact: { minHeight: 31, paddingVertical: 2, paddingHorizontal: 3 },
  instrumentGlyph: { width: 48, height: 42, borderRadius: 9, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  instrument: { color: colors.text, fontWeight: "700", fontSize: 11, textAlign: "center" }, instrumentCompact: { fontSize: 9 }, trackName: { color: colors.muted, fontSize: 9, marginTop: 3 }, trackNameCompact: { fontSize: 8, marginTop: 1 },
  sfButton: { marginHorizontal: 6, marginBottom: 4, minHeight: 27, paddingHorizontal: 5, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: "#282034", borderRadius: 6 }, sfButtonCompact: { minHeight: 17, marginHorizontal: 3, marginBottom: 1, paddingHorizontal: 3, gap: 2 }, sfText: { color: "#D4B6FF", fontSize: 8, fontWeight: "700", flexShrink: 1 }, sfTextCompact: { fontSize: 7 },
  midiBadge: { minHeight: 25, marginHorizontal: 6, marginBottom: 6, paddingHorizontal: 5, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#20232D", borderRadius: 6 }, midiBadgeCompact: { minHeight: 17, marginHorizontal: 3, marginBottom: 1, paddingHorizontal: 3, gap: 2 }, midiDot: { width: 6, height: 6, borderRadius: 3 }, midiText: { color: colors.muted, fontSize: 8, flex: 1, fontWeight: "700" }, midiTextCompact: { fontSize: 7 },
  meterTrack: { height: 19, backgroundColor: "#303440", borderRadius: 12, marginHorizontal: 8, overflow: "hidden", justifyContent: "center" }, meterTrackCompact: { height: 10, marginHorizontal: 4 },
  volumeFaderCompact: { flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center", gap: 1, marginHorizontal: 3, marginVertical: 1 }, volumeFaderRail: { flex: 1, width: 20, minHeight: 12, overflow: "hidden", position: "relative", backgroundColor: "#292C36", borderColor: "#3A3D49", borderWidth: 1, borderRadius: 10 }, volumeFaderFill: { position: "absolute", left: 1, right: 1, bottom: 1, borderRadius: 8 }, volumeFaderThumb: { position: "absolute", left: 2, right: 2, height: 5, borderWidth: 1, borderRadius: 4, backgroundColor: "#F7F6FA" },
  meterFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 12 }, volumeText: { color: "#101116", fontSize: 9, fontWeight: "900", alignSelf: "center" },
  faderRow: { height: 94, flexDirection: "row", alignItems: "center", justifyContent: "space-evenly", marginTop: 7 }, faderRowCompact: { height: 52, marginTop: 2 },
  faderRail: { width: 12, height: 76, backgroundColor: "#292C36", borderRadius: 7, justifyContent: "flex-end", position: "relative" }, faderRailCompact: { width: 10, height: 45 }, faderButtonCompact: { width: 19, height: 21, borderRadius: 4 },
  faderFill: { position: "absolute", bottom: 0, left: 0, right: 0, borderRadius: 7, opacity: 0.55 },
  faderCap: { position: "absolute", left: -6, width: 24, height: 11, backgroundColor: "#E2E3E8", borderWidth: 2, borderRadius: 4, shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 2 },
  faderButton: { width: 22, height: 27, alignItems: "center", justifyContent: "center", backgroundColor: "#242732", borderRadius: 6 },
  panRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: 6, marginBottom: 7 }, panRowCompact: { paddingHorizontal: 2, marginBottom: 2 }, panLabelCompact: { color: colors.muted, fontWeight: "900", fontSize: 7 }, panButton: { color: colors.muted, fontWeight: "800", fontSize: 10, paddingHorizontal: 3 }, panText: { color: colors.text, fontWeight: "700", fontSize: 9 },
  controlRow: { flexDirection: "row", justifyContent: "space-evenly" }, controlRowCompact: { marginTop: 1 }, controlButton: { width: 38, height: 34, borderRadius: 8, backgroundColor: "#252833", alignItems: "center", justifyContent: "center" }, controlButtonCompact: { width: 29, height: 24, borderRadius: 5 }, activeControl: { backgroundColor: colors.purple }, mutedControl: { backgroundColor: "#B93848" }, muteText: { color: colors.text, fontWeight: "900", fontSize: 16 }, muteTextCompact: { fontSize: 12 }, activeText: { color: "white" },
  fxButton: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", marginHorizontal: 6, marginTop: 7, backgroundColor: "#20232D", borderRadius: 7, paddingVertical: 6 }, fxButtonCompact: { marginHorizontal: 3, marginTop: 1, paddingVertical: 2 }, fxLabel: { color: "#C9B4FF", fontWeight: "800", fontSize: 9 }, fxLabelCompact: { fontSize: 7 }, fxValue: { color: colors.muted, fontSize: 9, fontWeight: "700" }, fxValueCompact: { fontSize: 7 },
  fxPanel: { marginHorizontal: 5, marginTop: 5, backgroundColor: "#11131A", borderRadius: 7, paddingVertical: 5, gap: 6 }, fxLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-around" }, step: { color: "white", fontSize: 16, fontWeight: "700", paddingHorizontal: 4 },
});
