import type { CurrencyCode, MinorUnits } from '@savora/finance-models';
import { formatMoney, type FormatMoneyOptions } from '@savora/finance-core';
import type { ColorToken, TypographyVariant } from '@/theme';
import { AppText } from './AppText';

interface MoneyTextProps {
  amountMinor: MinorUnits;
  currency: CurrencyCode;
  variant?: TypographyVariant;
  /** `signed` colors positive amounts green and negative amounts red. */
  tone?: 'neutral' | 'signed';
  signDisplay?: FormatMoneyOptions['signDisplay'];
}

/** Renders an integer minor-unit amount. All money in the UI should go through this component. */
export function MoneyText({
  amountMinor,
  currency,
  variant = 'amount',
  tone = 'neutral',
  signDisplay,
}: MoneyTextProps) {
  const formatted = formatMoney(amountMinor, currency, signDisplay ? { signDisplay } : {});
  let color: ColorToken = 'text';
  if (tone === 'signed' && amountMinor > 0) color = 'positive';
  if (tone === 'signed' && amountMinor < 0) color = 'negative';

  return (
    <AppText variant={variant} color={color}>
      {formatted}
    </AppText>
  );
}
