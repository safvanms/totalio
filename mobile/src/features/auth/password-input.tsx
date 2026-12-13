import * as React from "react";
import { Pressable, TextInput, View, type TextInputProps } from "react-native";
import { Eye, EyeOff } from "lucide-react-native";
import { Icon, Input } from "~/components/ui";

/** The website's PasswordInput: a show / hide toggle inside the field. */
export const PasswordInput = React.forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { invalid?: boolean; revealed?: boolean }>(({ invalid, revealed, ...props }, ref) => {
  const [show, setShow] = React.useState(false);
  React.useEffect(() => {
    if (revealed !== undefined) setShow(revealed);
  }, [revealed]);
  return (
    <View className="relative justify-center">
      <Input ref={ref} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} className="pr-12" invalid={invalid} {...props} />
      <Pressable
        onPress={() => setShow((s) => !s)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={show ? "Hide password" : "Show password"}
        className="absolute right-1 h-9 w-9 items-center justify-center rounded-md active:bg-muted"
      >
        <Icon as={show ? EyeOff : Eye} size={16} className="text-muted-foreground" />
      </Pressable>
    </View>
  );
});
PasswordInput.displayName = "PasswordInput";

/** Same scoring as the sign-up form on the website. */
export function strength(p: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (!p) return { score: 0, label: "" };
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[A-Za-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  const score = Math.min(3, s) as 0 | 1 | 2 | 3;
  return { score, label: ["Too short", "Okay", "Good", "Strong"][score] };
}
