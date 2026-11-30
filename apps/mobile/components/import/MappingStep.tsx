import { DATE_FORMAT_LABELS, DATE_FORMATS, applyMapping } from '@savora/finance-import';
import type { CurrencyCode, DateFormat, DecimalSeparator } from '@savora/finance-models';
import { formatMoney } from '@savora/finance-core';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ChipSelect } from '@/components/ChipSelect';
import { SectionHeader } from '@/components/SectionHeader';
import { SwitchRow } from '@/components/SwitchRow';
import { columnLabels, type MappingDraft, mappingFromDraft } from '@/services/import-mapping-draft';
import { formatIsoDate } from '@/services/dates';
import { colors, spacing } from '@/theme';

const NONE = 'none';
const PREVIEW_ROWS = 5;

interface MappingStepProps {
  rows: readonly { lineNumber: number; fields: string[] }[];
  draft: MappingDraft;
  onChange: (draft: MappingDraft) => void;
  currency: CurrencyCode;
  dateFormatCandidates: readonly DateFormat[];
  notes: readonly string[];
  onContinue: () => void;
}

export function MappingStep({
  rows,
  draft,
  onChange,
  currency,
  dateFormatCandidates,
  notes,
  onContinue,
}: MappingStepProps) {
  const labels = useMemo(() => columnLabels(rows, draft.hasHeaderRow), [rows, draft.hasHeaderRow]);
  const columnOptions = labels.map((label, index) => ({ value: String(index), label }));
  const optionalColumnOptions = [{ value: NONE, label: 'None' }, ...columnOptions];
  const result = useMemo(() => mappingFromDraft(draft), [draft]);

  const preview = useMemo(
    () =>
      result.ok
        ? applyMapping(rows.slice(0, PREVIEW_ROWS + 1), result.mapping, currency).slice(
            0,
            PREVIEW_ROWS,
          )
        : [],
    [result, rows, currency],
  );

  const set = <K extends keyof MappingDraft>(key: K, value: MappingDraft[K]) =>
    onChange({ ...draft, [key]: value });
  const toColumn = (value: string) => (value === NONE ? null : Number(value));
  const fromColumn = (value: number | null) => (value === null ? null : String(value));

  return (
    <>
      {notes.length > 0 ? (
        <Card style={styles.notes}>
          {notes.map((note) => (
            <AppText key={note} variant="caption" color="textSecondary">
              {note}
            </AppText>
          ))}
        </Card>
      ) : null}

      <Card>
        <SwitchRow
          label="First row is a header"
          description="Turn off if the first row is already a transaction."
          value={draft.hasHeaderRow}
          onValueChange={(value) => set('hasHeaderRow', value)}
        />
      </Card>

      <ChipSelect
        label="Date column"
        options={columnOptions}
        value={fromColumn(draft.dateColumn)}
        onChange={(v) => set('dateColumn', toColumn(v))}
      />
      <ChipSelect
        label={
          dateFormatCandidates.length > 1
            ? 'Date order (please confirm, the file is ambiguous)'
            : 'Date order'
        }
        options={DATE_FORMATS.map((format) => ({
          value: format,
          label: DATE_FORMAT_LABELS[format],
        }))}
        value={draft.dateFormat}
        onChange={(v) => set('dateFormat', v)}
      />
      <ChipSelect
        label="Description column"
        options={columnOptions}
        value={fromColumn(draft.descriptionColumn)}
        onChange={(v) => set('descriptionColumn', toColumn(v))}
      />
      <ChipSelect
        label="Amount layout"
        options={[
          { value: 'signed', label: 'One amount column' },
          { value: 'split', label: 'Separate in / out columns' },
        ]}
        value={draft.amountKind}
        onChange={(v) => set('amountKind', v)}
      />
      {draft.amountKind === 'signed' ? (
        <>
          <ChipSelect
            label="Amount column"
            options={columnOptions}
            value={fromColumn(draft.amountColumn)}
            onChange={(v) => set('amountColumn', toColumn(v))}
          />
          <Card>
            <SwitchRow
              label="Spending is shown as positive"
              description="Common in credit card exports. Turn on so purchases are recorded as money out."
              value={draft.invert}
              onValueChange={(value) => set('invert', value)}
            />
          </Card>
        </>
      ) : (
        <>
          <ChipSelect
            label="Money out (debit) column"
            options={columnOptions}
            value={fromColumn(draft.debitColumn)}
            onChange={(v) => set('debitColumn', toColumn(v))}
          />
          <ChipSelect
            label="Money in (credit) column"
            options={columnOptions}
            value={fromColumn(draft.creditColumn)}
            onChange={(v) => set('creditColumn', toColumn(v))}
          />
        </>
      )}
      <ChipSelect<DecimalSeparator>
        label="Decimal separator"
        options={[
          { value: '.', label: 'Dot (1,234.56)' },
          { value: ',', label: 'Comma (1.234,56)' },
        ]}
        value={draft.decimalSeparator}
        onChange={(v) => set('decimalSeparator', v)}
      />
      <ChipSelect
        label="Bank transaction ID column (optional)"
        options={optionalColumnOptions}
        value={fromColumn(draft.externalIdColumn) ?? NONE}
        onChange={(v) => set('externalIdColumn', toColumn(v))}
      />

      <SectionHeader
        title="Preview"
        caption={`First ${PREVIEW_ROWS} rows as Savora will read them`}
      />
      <Card style={styles.preview}>
        {result.ok ? (
          preview.map((row, index) => (
            <View key={row.lineNumber} style={[styles.previewRow, index > 0 && styles.divider]}>
              {row.status === 'valid' ? (
                <>
                  <View style={styles.flex}>
                    <AppText numberOfLines={1}>{row.draft.description}</AppText>
                    <AppText variant="caption" color="textMuted">
                      {formatIsoDate(row.draft.date)}
                    </AppText>
                  </View>
                  <AppText
                    variant="bodyStrong"
                    color={row.draft.amountMinor < 0 ? 'negative' : 'positive'}
                  >
                    {formatMoney(row.draft.amountMinor, currency)}
                  </AppText>
                </>
              ) : (
                <AppText
                  variant="caption"
                  color={row.status === 'invalid' ? 'negative' : 'textMuted'}
                >
                  Line {row.lineNumber}:{' '}
                  {row.status === 'invalid' ? row.errors.join('; ') : `skipped (${row.reason})`}
                </AppText>
              )}
            </View>
          ))
        ) : (
          <AppText color="textSecondary">
            Choose the {result.missing.join(', ')} to see a preview.
          </AppText>
        )}
      </Card>

      <Button label="Review import" onPress={onContinue} disabled={!result.ok} block />
    </>
  );
}

const styles = StyleSheet.create({
  notes: { backgroundColor: colors.accentSubtle, gap: spacing.xs },
  preview: { gap: 0, paddingVertical: spacing.xs },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1 },
});
