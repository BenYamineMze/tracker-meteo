import { useState } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import Svg, { Polyline } from "react-native-svg";

type Props = {
  values: number[];
  color: string;
  height?: number;
};

/** Petite courbe de tendance, sans axes : on veut voir le sens, pas les valeurs. */
export function Sparkline({ values, color, height = 40 }: Props) {
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1; // évite une division par zéro si la courbe est plate
  const margin = 3;

  const points = values
    .map((value, i) => {
      const x = (i / Math.max(values.length - 1, 1)) * width;
      const y = margin + (1 - (value - min) / span) * (height - 2 * margin);
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <View style={{ height }} onLayout={onLayout}>
      {width > 0 && values.length > 1 && (
        <Svg width={width} height={height}>
          <Polyline points={points} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
        </Svg>
      )}
    </View>
  );
}
