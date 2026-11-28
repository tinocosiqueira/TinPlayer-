import { useEffect, useRef } from "react";
import { Animated, Easing, Platform, StyleSheet, Text, View } from "react-native";

type AnimatedSplashProps = { onFinish: () => void };

const useNativeDriver = Platform.OS !== "web";

export function AnimatedSplash({ onFinish }: AnimatedSplashProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const entrance = Animated.parallel([
      Animated.timing(progress, {
        toValue: 1,
        duration: 720,
        easing: Easing.out(Easing.back(1.25)),
        useNativeDriver,
      }),
      Animated.timing(rotation, {
        toValue: 1,
        duration: 1850,
        easing: Easing.out(Easing.cubic),
        useNativeDriver,
      }),
    ]);
    const intro = Animated.sequence([
      entrance,
      Animated.delay(950),
      Animated.timing(progress, { toValue: 0, duration: 360, easing: Easing.in(Easing.quad), useNativeDriver }),
    ]);
    intro.start(({ finished }) => { if (finished) onFinish(); });
    return () => intro.stop();
  }, [onFinish, progress, rotation]);

  const markScale = progress.interpolate({ inputRange: [0, 0.72, 1], outputRange: [0.62, 1.08, 1] });
  const spin = rotation.interpolate({ inputRange: [0, 1], outputRange: ["-24deg", "336deg"] });
  const wordOpacity = progress.interpolate({ inputRange: [0, 0.45, 0.8, 1], outputRange: [0, 0, 1, 1] });
  const wordOffset = progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [12, 12, 0] });

  return (
    <Animated.View accessibilityLabel="Abertura animada TinPlayer" accessibilityRole="progressbar" style={[styles.overlay, { opacity: progress }]}>
      <View style={styles.center}>
        <View style={styles.markArea}>
          <Animated.View style={[styles.orbit, { transform: [{ rotate: spin }, { scale: markScale }] }]} />
          <Animated.Image
            source={require("../../assets/images/splash-icon.png")}
            resizeMode="contain"
            style={[styles.mark, { opacity: progress, transform: [{ scale: markScale }] }]}
          />
        </View>
        <Animated.View style={{ opacity: wordOpacity, transform: [{ translateY: wordOffset }] }}>
          <View style={styles.wordmark}>
            <Text style={styles.tin}>Tin</Text><Text style={styles.player}>Player</Text>
          </View>
          <Text style={styles.tagline}>MIXER · PERFORMANCE · AO VIVO</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 9999, elevation: 24, alignItems: "center", justifyContent: "center", backgroundColor: "#0C0D12" },
  center: { alignItems: "center", justifyContent: "center" },
  markArea: { width: 190, height: 170, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  orbit: { position: "absolute", width: 164, height: 164, borderRadius: 82, borderWidth: 1, borderColor: "#9A40F255", borderTopColor: "#8B5CF6", borderRightColor: "#438BFA55" },
  mark: { width: 138, height: 138 },
  wordmark: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 5 },
  tin: { color: "#9A40F2", fontSize: 34, fontWeight: "900", letterSpacing: -1.2 },
  player: { color: "#F7F6FA", fontSize: 34, fontWeight: "900", letterSpacing: -1.2 },
  tagline: { color: "#85899A", fontSize: 9, fontWeight: "800", letterSpacing: 2.2, textAlign: "center", marginTop: 8 },
});
