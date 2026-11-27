import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Track } from "@/lib/tinplayer/model";

const colors = { bg: "#111319", panel: "#191C25", line: "#303442", muted: "#A8ADBD", text: "#F6F5FA", purple: "#9D4DFF", green: "#22D68A" };

type Props = { track: Track; index: number; width: number; onChange: (patch: Partial<Track>) => void; onEdit: () => void };

export function ChannelStrip({ track, index, width, onChange, onEdit }: Props) {
  const [fxOpen, setFxOpen] = useState(false);
  const adjust = (key: "volume" | "pan", amount: number) => onChange({ [key]: Math.max(key === "pan" ? -100 : 0, Math.min(100, track[key] + amount)) });
  return (
    <View style={[styles.strip, { width, borderColor: track.solo ? track.color : colors.line }, track.solo && styles.soloGlow]}>
      <Pressable onPress={onEdit} style={[styles.head, { backgroundColor: track.color }]}><Text style={styles.headText}>P{index + 1}</Text></Pressable>
      <Pressable onPress={onEdit} style={styles.instrumentBox}>
        <View style={[styles.instrumentGlyph, { backgroundColor: `${track.color}24` }]}><Ionicons name={index === 5 ? "musical-notes" : "musical-note"} size={24} color={track.color} /></View>
        <Text numberOfLines={1} style={styles.instrument}>{track.instrument}</Text>
        <Text numberOfLines={1} style={styles.trackName}>{track.name}</Text>
      </Pressable>
      <Pressable onPress={() => adjust("volume", 5)} onLongPress={() => onChange({ volume: 0 })} style={styles.meterTrack} accessibilityLabel={`Volume ${track.volume}%; toque para aumentar`}>
        <View style={[styles.meterFill, { width: `${track.volume}%`, backgroundColor: track.muted ? "#4A4D58" : colors.green }]} />
        <Text style={styles.volumeText}>{track.volume}%</Text>
      </Pressable>
      <View style={styles.faderRow}>
        <Pressable onPress={() => adjust("volume", -5)} style={styles.faderButton}><Ionicons name="remove" size={17} color={colors.muted} /></Pressable>
        <View style={styles.faderRail}><View style={[styles.faderFill, { height: `${track.volume}%`, backgroundColor: track.color }]} /><View style={[styles.faderCap, { bottom: `${Math.max(0, Math.min(94, track.volume - 3))}%`, borderColor: track.color }]} /></View>
        <Pressable onPress={() => adjust("volume", 5)} style={styles.faderButton}><Ionicons name="add" size={17} color={colors.muted} /></Pressable>
      </View>
      <View style={styles.panRow}>
        <Pressable onPress={() => adjust("pan", -10)}><Text style={styles.panButton}>L</Text></Pressable>
        <Text style={styles.panText}>{track.pan === 0 ? "C" : track.pan < 0 ? `L${Math.abs(track.pan)}` : `R${track.pan}`}</Text>
        <Pressable onPress={() => adjust("pan", 10)}><Text style={styles.panButton}>R</Text></Pressable>
      </View>
      <View style={styles.controlRow}>
        <Pressable onPress={() => onChange({ solo: !track.solo })} style={[styles.controlButton, track.solo && styles.activeControl]} accessibilityLabel="Solo"><Ionicons name="headset" size={17} color={track.solo ? "#FFFFFF" : colors.muted} /></Pressable>
        <Pressable onPress={() => onChange({ muted: !track.muted })} style={[styles.controlButton, track.muted && styles.mutedControl]} accessibilityLabel="Mute"><Text style={[styles.muteText, track.muted && styles.activeText]}>M</Text></Pressable>
      </View>
      <Pressable onPress={() => setFxOpen(!fxOpen)} style={styles.fxButton}><Text style={styles.fxLabel}>FX</Text><Text style={styles.fxValue}>D {track.fx.delay}% · R {track.fx.reverb}%</Text><Ionicons name={fxOpen ? "chevron-up" : "chevron-down"} size={14} color={colors.muted} /></Pressable>
      {fxOpen && <View style={styles.fxPanel}>
        <View style={styles.fxLine}><Text style={styles.fxLabel}>DELAY</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, delay: Math.max(0, track.fx.delay - 5) } })}><Text style={styles.step}>−</Text></Pressable><Text style={styles.fxValue}>{track.fx.delay}</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, delay: Math.min(100, track.fx.delay + 5) } })}><Text style={styles.step}>+</Text></Pressable></View>
        <View style={styles.fxLine}><Text style={styles.fxLabel}>REVERB</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, reverb: Math.max(0, track.fx.reverb - 5) } })}><Text style={styles.step}>−</Text></Pressable><Text style={styles.fxValue}>{track.fx.reverb}</Text><Pressable onPress={() => onChange({ fx: { ...track.fx, reverb: Math.min(100, track.fx.reverb + 5) } })}><Text style={styles.step}>+</Text></Pressable></View>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { backgroundColor: colors.panel, borderWidth: 1, borderRadius: 13, overflow: "hidden", marginRight: 9, paddingBottom: 9 },
  soloGlow: { borderWidth: 2, shadowColor: colors.purple, shadowOpacity: 0.5, shadowRadius: 8 },
  head: { height: 31, alignItems: "center", justifyContent: "center" }, headText: { color: "white", fontWeight: "900", fontSize: 15 },
  instrumentBox: { padding: 9, alignItems: "center", minHeight: 93, justifyContent: "center" },
  instrumentGlyph: { width: 48, height: 42, borderRadius: 9, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  instrument: { color: colors.text, fontWeight: "700", fontSize: 11, textAlign: "center" }, trackName: { color: colors.muted, fontSize: 9, marginTop: 3 },
  meterTrack: { height: 19, backgroundColor: "#303440", borderRadius: 12, marginHorizontal: 8, overflow: "hidden", justifyContent: "center" },
  meterFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 12 }, volumeText: { color: "#101116", fontSize: 9, fontWeight: "900", alignSelf: "center" },
  faderRow: { height: 94, flexDirection: "row", alignItems: "center", justifyContent: "space-evenly", marginTop: 7 },
  faderRail: { width: 12, height: 76, backgroundColor: "#292C36", borderRadius: 7, justifyContent: "flex-end", position: "relative" },
  faderFill: { position: "absolute", bottom: 0, left: 0, right: 0, borderRadius: 7, opacity: 0.55 },
  faderCap: { position: "absolute", left: -6, width: 24, height: 11, backgroundColor: "#E2E3E8", borderWidth: 2, borderRadius: 4, shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 2 },
  faderButton: { width: 22, height: 27, alignItems: "center", justifyContent: "center", backgroundColor: "#242732", borderRadius: 6 },
  panRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: 6, marginBottom: 7 }, panButton: { color: colors.muted, fontWeight: "800", fontSize: 10, paddingHorizontal: 3 }, panText: { color: colors.text, fontWeight: "700", fontSize: 9 },
  controlRow: { flexDirection: "row", justifyContent: "space-evenly" }, controlButton: { width: 38, height: 34, borderRadius: 8, backgroundColor: "#252833", alignItems: "center", justifyContent: "center" }, activeControl: { backgroundColor: colors.purple }, mutedControl: { backgroundColor: "#B93848" }, muteText: { color: colors.text, fontWeight: "900", fontSize: 16 }, activeText: { color: "white" },
  fxButton: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", marginHorizontal: 6, marginTop: 7, backgroundColor: "#20232D", borderRadius: 7, paddingVertical: 6 }, fxLabel: { color: "#C9B4FF", fontWeight: "800", fontSize: 9 }, fxValue: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  fxPanel: { marginHorizontal: 5, marginTop: 5, backgroundColor: "#11131A", borderRadius: 7, paddingVertical: 5, gap: 6 }, fxLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-around" }, step: { color: "white", fontSize: 16, fontWeight: "700", paddingHorizontal: 4 },
});
