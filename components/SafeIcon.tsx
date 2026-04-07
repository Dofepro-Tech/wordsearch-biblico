import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import {
    Platform,
    Text,
    type OpaqueColorValue,
    type StyleProp,
    type TextStyle,
} from "react-native";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

type SafeIconProps = {
  name: IoniconName;
  size: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<TextStyle>;
};

const WEB_FALLBACK: Partial<Record<IoniconName, string>> = {
  "logo-google": "G",
  "logo-facebook": "f",
  mail: "@",
  "person-outline": "U",
  "arrow-back": "<",
  menu: "=",
  cart: "$",
  gift: "*",
  speedometer: ">",
  "play-circle": ">",
  person: "U",
  close: "x",
};

export default function SafeIcon({ name, size, color, style }: SafeIconProps) {
  if (Platform.OS === "web") {
    return (
      <Text
        accessibilityRole="image"
        accessibilityLabel={name}
        style={[
          {
            color,
            fontSize: size,
            lineHeight: size + 2,
            fontWeight: "800",
            textAlign: "center",
            minWidth: size,
          },
          style,
        ]}
      >
        {WEB_FALLBACK[name] ?? "*"}
      </Text>
    );
  }

  return <Ionicons name={name} size={size} color={color} style={style} />;
}
