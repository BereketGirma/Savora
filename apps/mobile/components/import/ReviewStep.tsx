import { formatMoney } from '@savora/finance-core';
import type { Category, CurrencyCode } from '@savora/finance-models';
import { StyleSheet, Switch, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { SectionHeader } from '@/components/SectionHeader';
import { SwitchRow } from '@/components/SwitchRow';
import { TextField } from '@/components/TextField';
import { formatIsoDate } from '@/services/dates';
import type { ImportReview, ReviewRow } from '@/services/import-review';
import { colors, spacing } from '@/theme';

/** Long lists are capped on screen; counts always reflect the whole file. */
const MAX_LISTED = 50;

interface ReviewStepProps {
  review: ImportReview;
  currency: CurrencyCode;
  accountName: string;
  categories: readonly Category[];
  onToggle: (lineNumber: number, include: boolean) => void;
  saveMapping: boolean;
  onSaveMappingChange: (value: boolean) => void;
  mappingName: string;
  onMappingNameChange: (value: string) => void;
  importing: boolean;
  onImport: () => void;
}

function Row({
  row,
  currency,
  categoryName,
  onToggle,
  divider,
}: {
  row: ReviewRow;
  currency: CurrencyCode;
  categoryName: string | null;
  onToggle?: (include: boolean) => void;
  divider: boolean;
}) {
  const amount = formatMoney(row.draft.amountMinor, currency);
  const details = [formatIsoDate(row.draft.date), categoryName, row.duplicateReason]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[styles.row, divider && styles.divider]}>
      <View style={styles.flex}>
        <AppText numberOfLines={1}>{row.draft.description}</AppText>
        <AppText variant="caption" color="textMuted">
          {details}
        </AppText>
      </View>
      <AppText variant="bodyStrong" color={row.draft.amountMinor < 0 ? 'negative' : 'positive'}>
        {amount}
      </AppText>
      {onToggle ? (
        <Switch
          accessibilityLabel={`Import ${row.draft.description}, ${amount}`}
          value={row.include}
          onValueChange={onToggle}
          trackColor={{ true: colors.accent, false: colors.border }}
        />
      ) : null}
    </View>
  );
}

export function ReviewStep(props: ReviewStepProps) {
  const { review, currency, categories } = props;
  const categoryName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? null;
  const flagged = review.rows.filter((r) => r.duplicate !== 'unique');
  const clean = review.rows.filter((r) => r.duplicate === 'unique');
  const selectedCount = review.rows.filter((r) => r.include).length;
  const categorizedCount = review.rows.filter((r) => r.include && r.suggestedCategoryId).length;

  return (
    <>
      <Card>
        <AppText variant="heading">
          {selectedCount} transaction{selectedCount === 1 ? '' : 's'} ready to import
        </AppText>
        <AppText color="textSecondary">Into {props.accountName}</AppText>
        <AppText variant="caption" color="textMuted">
          {clean.length} new · {flagged.length} possible duplicate{flagged.length === 1 ? '' : 's'}{' '}
          · {review.invalid.length} with errors · {review.skipped.length} skipped
          {categorizedCount > 0 ? ` · ${categorizedCount} auto-categorized from your history` : ''}
        </AppText>
      </Card>

      {flagged.length > 0 ? (
        <>
          <SectionHeader
            title="Check possible duplicates"
            caption="Likely duplicates start switched off. You decide."
          />
          <Card style={styles.list}>
            {flagged.slice(0, MAX_LISTED).map((row, index) => (
              <Row
                key={row.lineNumber}
                row={row}
                currency={currency}
                categoryName={categoryName(row.suggestedCategoryId)}
                divider={index > 0}
                onToggle={(include) => props.onToggle(row.lineNumber, include)}
              />
            ))}
            {flagged.length > MAX_LISTED ? (
              <AppText variant="caption" color="textMuted">
                …and {flagged.length - MAX_LISTED} more, using the default choice.
              </AppText>
            ) : null}
          </Card>
        </>
      ) : null}

      {review.invalid.length > 0 ? (
        <>
          <SectionHeader
            title="Rows that can't be imported"
            caption="Fix these in the file, or adjust the column mapping."
          />
          <Card>
            {review.invalid.slice(0, MAX_LISTED).map((row) => (
              <AppText key={row.lineNumber} variant="caption" color="negative">
                Line {row.lineNumber}: {row.errors.join('; ')}
              </AppText>
            ))}
            {review.invalid.length > MAX_LISTED ? (
              <AppText variant="caption" color="textMuted">
                …and {review.invalid.length - MAX_LISTED} more.
              </AppText>
            ) : null}
          </Card>
        </>
      ) : null}

      {clean.length > 0 ? (
        <>
          <SectionHeader
            title="New transactions"
            caption={clean.length > 10 ? `Showing 10 of ${clean.length}` : undefined}
          />
          <Card style={styles.list}>
            {clean.slice(0, 10).map((row, index) => (
              <Row
                key={row.lineNumber}
                row={row}
                currency={currency}
                categoryName={categoryName(row.suggestedCategoryId)}
                divider={index > 0}
              />
            ))}
          </Card>
        </>
      ) : null}

      <Card>
        <SwitchRow
          label="Remember these columns"
          description="Files with the same header row will be mapped automatically next time."
          value={props.saveMapping}
          onValueChange={props.onSaveMappingChange}
        />
        {props.saveMapping ? (
          <TextField
            label="Format name"
            value={props.mappingName}
            onChangeText={props.onMappingNameChange}
            maxLength={100}
          />
        ) : null}
      </Card>

      <Button
        label={
          props.importing
            ? 'Importing…'
            : `Import ${selectedCount} transaction${selectedCount === 1 ? '' : 's'}`
        }
        onPress={props.onImport}
        disabled={props.importing || selectedCount === 0}
        block
      />
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: 0, paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
});
