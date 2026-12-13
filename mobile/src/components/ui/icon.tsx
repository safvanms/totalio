import * as React from "react";
import type { LucideIcon, LucideProps } from "lucide-react-native";
import { cssInterop } from "nativewind";

/**
 * A Lucide icon sized and coloured with classes, like the website:
 *   <Icon as={Receipt} className="h-4 w-4 text-muted-foreground" />
 * (lucide-react-native has the same icon names as the web's lucide-react.)
 */
type Props = Omit<LucideProps, "ref"> & { as: LucideIcon; className?: string; width?: number; height?: number };

function IconImpl({ as: C, color, width, height, size, strokeWidth = 2, ...rest }: Props) {
  return <C color={color ?? "#888"} size={size ?? width ?? height ?? 16} strokeWidth={strokeWidth} {...rest} />;
}

cssInterop(IconImpl, {
  className: { target: "style", nativeStyleToProp: { color: true, width: true, height: true } },
});

export const Icon = IconImpl as React.FC<Props>;
