/** The Foodo wordmark, drawn so it can turn light on a dark screen. */
import Svg, { Circle, Path } from "react-native-svg";
import { brand, logoGeometry } from "@foodo/tokens";

import { useTheme } from "../theme";

export function FoodoLogo({ height = 32 }: { height?: number }) {
  const theme = useTheme();
  const g = logoGeometry.wordmark;
  const [, , w, h] = g.viewBox.split(" ").map(Number);
  return (
    <Svg width={(height * w) / h} height={height} viewBox={g.viewBox} accessibilityRole="image" accessibilityLabel="Foodo">
      <Path fill={theme.isDark ? theme.colors.ink[900] : theme.colors.leaf[700]} d={g.d} />
      <Circle cx={g.ping.cx} cy={g.ping.cy} r={g.ping.r} fill={brand.saffron} />
    </Svg>
  );
}
