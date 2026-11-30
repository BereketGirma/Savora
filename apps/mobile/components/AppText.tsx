import { Text, type TextProps } from 'react-native';
import { type ColorToken, colors, type TypographyVariant, typography } from '@/theme';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  color?: ColorToken;
}

/** Text with theme typography and color tokens applied. Use instead of raw `Text`. */
export function AppText({ variant = 'body', color = 'text', style, ...rest }: AppTextProps) {
  return <Text style={[typography[variant], { color: colors[color] }, style]} {...rest} />;
}
