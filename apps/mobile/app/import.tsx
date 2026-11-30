import {
  applyMapping,
  detectMapping,
  headerSignature,
  type ParsedCsv,
} from '@savora/finance-import';
import type { CsvColumnMapping, DateFormat } from '@savora/finance-models';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ChipSelect } from '@/components/ChipSelect';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { FormScreen } from '@/components/FormScreen';
import { MappingStep } from '@/components/import/MappingStep';
import { ReviewStep } from '@/components/import/ReviewStep';
import { StatusView } from '@/components/StatusView';
import { useRepositories } from '@/hooks/database-context';
import { useMutation, useQuery } from '@/hooks/use-query';
import { userMessage } from '@/services/errors';
import {
  draftFromMapping,
  EMPTY_DRAFT,
  type MappingDraft,
  mappingFromDraft,
} from '@/services/import-mapping-draft';
import {
  buildImportReview,
  type ImportReview,
  loadReviewContext,
  selectedDrafts,
} from '@/services/import-review';
import { pickAndParseCsv } from '@/services/read-csv-file';

interface LoadedFile {
  name: string;
  csv: ParsedCsv;
  signature: string;
  dateFormatCandidates: DateFormat[];
  notes: string[];
}

type Step =
  | { kind: 'pick' }
  | { kind: 'map'; file: LoadedFile; draft: MappingDraft }
  | { kind: 'review'; file: LoadedFile; mapping: CsvColumnMapping; review: ImportReview }
  | { kind: 'done'; imported: number };

export default function ImportScreen() {
  const params = useLocalSearchParams<{ accountId?: string }>();
  const repos = useRepositories();
  const mutate = useMutation();
  const data = useQuery(
    async (r) => ({ accounts: await r.accounts.list(), categories: await r.categories.list() }),
    [],
  );

  const [chosenAccountId, setAccountId] = useState<string | null>(params.accountId ?? null);
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveMapping, setSaveMapping] = useState(true);
  const [mappingName, setMappingName] = useState('');

  // With a single account there is nothing to choose.
  const onlyAccount = data.data?.accounts.length === 1 ? data.data.accounts[0]!.id : null;
  const accountId = chosenAccountId ?? onlyAccount;

  if (!data.data) {
    return (
      <StatusView
        loading={data.status === 'loading'}
        error={data.status === 'error' ? data.error : null}
      />
    );
  }
  const { categories } = data.data;
  const account = data.data.accounts.find((a) => a.id === accountId);

  if (data.data.accounts.length === 0) {
    return (
      <FormScreen>
        <EmptyState
          icon="wallet-outline"
          title="Add an account first"
          message="Imported transactions are added to one of your accounts."
          action={<Button label="Add account" onPress={() => router.push('/account-form')} />}
        />
      </FormScreen>
    );
  }

  const chooseFile = async () => {
    setError(null);
    setBusy(true);
    try {
      const picked = await pickAndParseCsv();
      if (picked.status === 'canceled') return;
      if (picked.status === 'error') {
        setError(picked.message);
        return;
      }
      const fields = picked.csv.rows.map((r) => r.fields);
      const detection = detectMapping(fields);
      const signature = headerSignature(fields[0] ?? []);
      const saved = await repos.importMappings.findBySignature(signature);
      const mapping = saved?.mapping ?? detection.mapping;
      const notes = saved
        ? [`Using your saved "${saved.name}" format. Check it still looks right.`]
        : detection.warnings;
      setMappingName(saved?.name ?? picked.fileName.replace(/\.[^.]+$/, ''));
      setStep({
        kind: 'map',
        file: {
          name: picked.fileName,
          csv: picked.csv,
          signature,
          dateFormatCandidates: detection.dateFormatCandidates,
          notes,
        },
        draft: mapping
          ? draftFromMapping(mapping)
          : { ...EMPTY_DRAFT, hasHeaderRow: detection.mapping?.hasHeaderRow ?? true },
      });
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const review = async (file: LoadedFile, draft: MappingDraft) => {
    const result = mappingFromDraft(draft);
    if (!result.ok || !account) return;
    setBusy(true);
    setError(null);
    try {
      // Duplicate checks only need existing transactions around the file's date range.
      const dates = applyMapping(file.csv.rows, result.mapping, account.currency).flatMap((row) =>
        row.status === 'valid' ? [row.draft.date] : [],
      );
      const context = await loadReviewContext(repos, account.id, dates);
      const fullReview = buildImportReview({
        rows: file.csv.rows,
        mapping: result.mapping,
        currency: account.currency,
        accountId: account.id,
        ...context,
      });
      setStep({ kind: 'review', file, mapping: result.mapping, review: fullReview });
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    if (step.kind !== 'review' || !account) return;
    setBusy(true);
    setError(null);
    try {
      const drafts = selectedDrafts(step.review.rows);
      const imported = await mutate(async (r) => {
        const count = await r.transactions.importDrafts(account.id, drafts);
        if (saveMapping && step.mapping.hasHeaderRow) {
          await r.importMappings.save(
            mappingName.trim() || step.file.name,
            step.file.signature,
            step.mapping,
          );
        }
        return count;
      });
      setStep({ kind: 'done', imported });
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <FormError message={error} />

      {step.kind === 'pick' ? (
        <>
          <AppText color="textSecondary">
            Import a CSV export from your bank. The file is read on this device only and is not
            uploaded anywhere. You will review everything before it is saved.
          </AppText>
          <ChipSelect
            label="Import into account"
            options={data.data.accounts.map((a) => ({
              value: a.id,
              label: `${a.name} (${a.currency})`,
            }))}
            value={accountId}
            onChange={setAccountId}
          />
          <Button
            label={busy ? 'Reading file…' : 'Choose CSV file'}
            onPress={() => void chooseFile()}
            disabled={!account || busy}
            block
          />
        </>
      ) : null}

      {step.kind === 'map' && account ? (
        <>
          <AppText variant="bodyStrong">{step.file.name}</AppText>
          <MappingStep
            rows={step.file.csv.rows}
            draft={step.draft}
            onChange={(draft) => setStep({ ...step, draft })}
            currency={account.currency}
            dateFormatCandidates={step.file.dateFormatCandidates}
            notes={step.file.notes}
            onContinue={() => void review(step.file, step.draft)}
          />
          <Button
            label="Choose a different file"
            variant="secondary"
            onPress={() => setStep({ kind: 'pick' })}
            block
          />
        </>
      ) : null}

      {step.kind === 'review' && account ? (
        <>
          <ReviewStep
            review={step.review}
            currency={account.currency}
            accountName={account.name}
            categories={categories}
            onToggle={(lineNumber, include) =>
              setStep({
                ...step,
                review: {
                  ...step.review,
                  rows: step.review.rows.map((row) =>
                    row.lineNumber === lineNumber ? { ...row, include } : row,
                  ),
                },
              })
            }
            saveMapping={saveMapping && step.mapping.hasHeaderRow}
            onSaveMappingChange={setSaveMapping}
            mappingName={mappingName}
            onMappingNameChange={setMappingName}
            importing={busy}
            onImport={() => void runImport()}
          />
          <Button
            label="Back to columns"
            variant="secondary"
            onPress={() =>
              setStep({ kind: 'map', file: step.file, draft: draftFromMapping(step.mapping) })
            }
            disabled={busy}
            block
          />
        </>
      ) : null}

      {step.kind === 'done' ? (
        <EmptyState
          icon="checkmark-circle-outline"
          title={`Imported ${step.imported} transaction${step.imported === 1 ? '' : 's'}`}
          message="They are saved in your encrypted local database."
          action={<Button label="Done" onPress={() => router.back()} />}
        />
      ) : null}
    </FormScreen>
  );
}
