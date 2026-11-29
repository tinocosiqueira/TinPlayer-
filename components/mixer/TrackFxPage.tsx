import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { FxPageName, Track } from "@/lib/tinplayer/model";

const c = { bg: "#10121A", panel: "#1B1E29", line: "#323645", text: "#F6F5FA", muted: "#A8ADBD", accent: "#C8A5FF", amber: "#F0B15B" };
const pages: { key: FxPageName; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "reverb", label: "REVERB", icon: "water-outline" },
  { key: "delay", label: "DELAY", icon: "repeat-outline" },
  { key: "chorus", label: "CHORUS", icon: "radio-outline" },
  { key: "compressor", label: "COMP", icon: "speedometer-outline" },
  { key: "eq", label: "EQ", icon: "options-outline" },
];

type Props = { track: Track; trackNumber: number; page: FxPageName; compact: boolean; onPageChange: (page: FxPageName) => void; onBack: () => void; onChange: (patch: Partial<Track>) => void };
type Parameter = { label: string; value: number; min: number; max: number; step: number; unit?: string; decimals?: number; change: (value: number) => void };

function ParameterRow({ parameter, compact }: { parameter: Parameter; compact: boolean }) {
  const { label, value, min, max, step, unit = "", decimals = 0, change } = parameter;
  const display = Number.isInteger(value) ? String(value) : value.toFixed(decimals || 1);
  return <View style={[styles.parameter, compact && styles.parameterCompact]}>
    <Text numberOfLines={1} style={[styles.parameterLabel, compact && styles.parameterLabelCompact]}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`Diminuir ${label}`} onPress={() => change(Math.max(min, Math.round((value - step) * 10 ** decimals) / 10 ** decimals))} style={styles.step}><Text style={styles.stepText}>−</Text></Pressable>
    <Text style={[styles.value, compact && styles.valueCompact]}>{display}{unit}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`Aumentar ${label}`} onPress={() => change(Math.min(max, Math.round((value + step) * 10 ** decimals) / 10 ** decimals))} style={styles.step}><Text style={styles.stepText}>+</Text></Pressable>
  </View>;
}

export function TrackFxPage({ track, trackNumber, page, compact, onPageChange, onBack, onChange }: Props) {
  const toggle = (enabled: boolean) => page === "eq"
    ? onChange({ eq: { ...track.eq, enabled } })
    : onChange({ fx: { ...track.fx, [page]: { ...track.fx[page], enabled } } });
  const setFx = (key: "reverb" | "delay" | "chorus" | "compressor", field: string, value: number | string | boolean) => onChange({ fx: { ...track.fx, [key]: { ...track.fx[key], [field]: value } } });
  const setEq = (field: string, value: number) => onChange({ eq: { ...track.eq, [field]: value } });
  const enabled = page === "eq" ? track.eq.enabled : track.fx[page].enabled;
  const title = pages.find(item => item.key === page)?.label ?? "FX";
  let parameters: Parameter[] = [];
  if (page === "reverb") parameters = [
    { label: "Mix", value: track.fx.reverb.amount, min: 0, max: 100, step: 5, unit: "%", change: value => setFx("reverb", "amount", value) },
    { label: "Tamanho", value: track.fx.reverb.size, min: 0, max: 100, step: 5, unit: "%", change: value => setFx("reverb", "size", value) },
    { label: "Decay", value: track.fx.reverb.decay, min: 0.1, max: 12, step: 0.1, unit: "s", decimals: 1, change: value => setFx("reverb", "decay", value) },
    { label: "Damping", value: track.fx.reverb.damping, min: 0, max: 100, step: 5, unit: "%", change: value => setFx("reverb", "damping", value) },
    { label: "Pré-delay", value: track.fx.reverb.preDelay, min: 0, max: 100, step: 5, unit: "ms", change: value => setFx("reverb", "preDelay", value) },
  ];
  if (page === "delay") parameters = [
    { label: "Mix", value: track.fx.delay.amount, min: 0, max: 100, step: 5, unit: "%", change: value => setFx("delay", "amount", value) },
    { label: "Tempo", value: track.fx.delay.time, min: 1, max: 2000, step: 25, unit: "ms", change: value => setFx("delay", "time", value) },
    { label: "Feedback", value: track.fx.delay.feedback, min: 0, max: 95, step: 5, unit: "%", change: value => setFx("delay", "feedback", value) },
    { label: "Tone", value: track.fx.delay.tone, min: 0, max: 100, step: 5, unit: "%", change: value => setFx("delay", "tone", value) },
  ];
  if (page === "chorus") parameters = [
    { label: "Mix", value: track.fx.chorus.amount, min: 0, max: 100, step: 5, unit: "%", change: value => setFx("chorus", "amount", value) },
    { label: "Rate", value: track.fx.chorus.rate, min: 0.1, max: 5, step: 0.1, unit: "Hz", decimals: 1, change: value => setFx("chorus", "rate", value) },
    { label: "Depth", value: track.fx.chorus.depth, min: 0, max: 20, step: 1, unit: "ms", change: value => setFx("chorus", "depth", value) },
    { label: "Voices", value: track.fx.chorus.voices, min: 1, max: 8, step: 1, change: value => setFx("chorus", "voices", value) },
  ];
  if (page === "compressor") parameters = [
    { label: "Threshold", value: track.fx.compressor.threshold, min: -60, max: 0, step: 3, unit: " dB", change: value => setFx("compressor", "threshold", value) },
    { label: "Ratio", value: track.fx.compressor.ratio, min: 1, max: 20, step: 1, unit: ":1", change: value => setFx("compressor", "ratio", value) },
    { label: "Attack", value: track.fx.compressor.attack, min: 0.1, max: 100, step: 1, unit: "ms", decimals: 1, change: value => setFx("compressor", "attack", value) },
    { label: "Release", value: track.fx.compressor.release, min: 10, max: 1000, step: 10, unit: "ms", change: value => setFx("compressor", "release", value) },
    { label: "Make-up", value: track.fx.compressor.makeup, min: 0, max: 24, step: 1, unit: " dB", change: value => setFx("compressor", "makeup", value) },
  ];
  if (page === "eq") parameters = [
    { label: "Corte baixo", value: track.eq.highPassHz, min: 20, max: 1000, step: 10, unit: " Hz", change: value => setEq("highPassHz", value) },
    { label: "Grave", value: track.eq.low, min: -12, max: 12, step: 1, unit: " dB", change: value => setEq("low", value) },
    { label: "Médio", value: track.eq.mid, min: -12, max: 12, step: 1, unit: " dB", change: value => setEq("mid", value) },
    { label: "Agudo", value: track.eq.high, min: -12, max: 12, step: 1, unit: " dB", change: value => setEq("high", value) },
    { label: "Corte alto", value: track.eq.lowPassHz, min: 2000, max: 20000, step: 250, unit: " Hz", change: value => setEq("lowPassHz", value) },
  ];
  return <View style={[styles.page, compact && styles.pageCompact]}>
    <View style={styles.titleRow}><Pressable onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Voltar aos controles da pista"><Ionicons name="arrow-back" size={compact ? 15 : 18} color={c.text} /></Pressable><Text numberOfLines={1} style={[styles.title, compact && styles.titleCompact]}>P{trackNumber} · {title}</Text><Pressable onPress={() => toggle(!enabled)} style={[styles.toggle, enabled && styles.toggleOn]}><Text style={styles.toggleText}>{enabled ? "ON" : "OFF"}</Text></Pressable></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
      {pages.map(item => <Pressable key={item.key} onPress={() => onPageChange(item.key)} style={[styles.tab, compact && styles.tabCompact, page === item.key && styles.tabActive]}><Ionicons name={item.icon} size={compact ? 11 : 14} color={page === item.key ? "white" : c.muted} /><Text style={[styles.tabText, compact && styles.tabTextCompact, page === item.key && { color: "white" }]}>{compact ? item.label : item.label}</Text></Pressable>)}
    </ScrollView>
    {page === "reverb" && <View style={styles.types}>{([ ["room", "ROOM"], ["hall", "HALL"], ["plate", "PLATE"] ] as const).map(([key, label]) => <Pressable key={key} onPress={() => setFx("reverb", "type", key)} style={[styles.typeChip, track.fx.reverb.type === key && styles.typeChipActive]}><Text style={[styles.typeText, track.fx.reverb.type === key && { color: "white" }]}>{label}</Text></Pressable>)}</View>}
    {page === "delay" && <View style={styles.types}>{([ ["stereo", "STEREO"], ["pingPong", "PING-PONG"], ["tape", "TAPE"] ] as const).map(([key, label]) => <Pressable key={key} onPress={() => setFx("delay", "type", key)} style={[styles.typeChip, track.fx.delay.type === key && styles.typeChipActive]}><Text style={[styles.typeText, track.fx.delay.type === key && { color: "white" }]}>{label}</Text></Pressable>)}</View>}
    <View style={styles.parameters}>{parameters.map(parameter => <ParameterRow key={parameter.label} parameter={parameter} compact={compact} />)}</View>
    <View style={styles.notice}><Ionicons name="information-circle-outline" size={compact ? 12 : 15} color={c.amber} /><Text style={[styles.noticeText, compact && styles.noticeTextCompact]}>Configuração salva nesta pista/cena. Processamento FX por pista ainda não está ligado ao motor de áudio Android.</Text></View>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 225, marginHorizontal: 4, marginTop: 4, marginBottom: 4, padding: 7, backgroundColor: c.bg, borderRadius: 8, gap: 5 }, pageCompact: { minHeight: 0, padding: 5, gap: 3 },
  titleRow: { height: 25, flexDirection: "row", alignItems: "center", gap: 6 }, title: { flex: 1, color: c.text, fontSize: 10, fontWeight: "900" }, titleCompact: { fontSize: 9 }, toggle: { minWidth: 28, alignItems: "center", paddingHorizontal: 5, paddingVertical: 3, borderRadius: 5, backgroundColor: "#3A3030" }, toggleOn: { backgroundColor: "#166B50" }, toggleText: { color: "white", fontWeight: "900", fontSize: 8 },
  tabs: { alignItems: "center", gap: 3 }, tab: { minHeight: 26, paddingHorizontal: 6, borderRadius: 5, backgroundColor: c.panel, flexDirection: "row", alignItems: "center", gap: 3 }, tabCompact: { minHeight: 22, paddingHorizontal: 5 }, tabActive: { backgroundColor: "#7140A4" }, tabText: { fontSize: 8, fontWeight: "800", color: c.muted }, tabTextCompact: { fontSize: 7 },
  types: { flexDirection: "row", gap: 4 }, typeChip: { flex: 1, minHeight: 20, alignItems: "center", justifyContent: "center", borderRadius: 4, backgroundColor: c.panel }, typeChipActive: { backgroundColor: "#44305E", borderColor: "#9D4DFF", borderWidth: 1 }, typeText: { color: c.muted, fontSize: 7, fontWeight: "900" },
  parameters: { gap: 1 }, parameter: { minHeight: 27, paddingHorizontal: 4, flexDirection: "row", alignItems: "center", gap: 3, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }, parameterCompact: { minHeight: 25 }, parameterLabel: { flex: 1, color: c.muted, fontSize: 9, fontWeight: "700" }, parameterLabelCompact: { fontSize: 8 }, step: { width: 23, height: 22, alignItems: "center", justifyContent: "center", borderRadius: 4, backgroundColor: c.panel }, stepText: { color: c.text, fontSize: 14, fontWeight: "900", lineHeight: 17 }, value: { width: 54, textAlign: "center", color: c.text, fontSize: 9, fontWeight: "800" }, valueCompact: { width: 47, fontSize: 8 },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 4, paddingHorizontal: 3, paddingVertical: 3, borderRadius: 4, backgroundColor: "#29251F" }, noticeText: { flex: 1, color: "#D4C6AB", fontSize: 8, lineHeight: 11 }, noticeTextCompact: { fontSize: 7, lineHeight: 9 },
});
