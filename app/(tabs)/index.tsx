import { useCallback, useState } from "react";
import { View } from "react-native";
import { AnimatedSplash } from "@/components/brand/AnimatedSplash";
import { TinPlayerApp } from "@/components/mixer/TinPlayerApp";

export default function HomeScreen() {
  const [showIntro, setShowIntro] = useState(true);
  const finishIntro = useCallback(() => setShowIntro(false), []);
  return <View style={{ flex: 1 }}>
    <TinPlayerApp />
    {showIntro ? <AnimatedSplash onFinish={finishIntro} /> : null}
  </View>;
}
