import { useCallback, useState } from 'react';
import { userMessage } from '@/services/errors';

/** Tracks a form's save state and turns failures into a user-facing message. */
export function useFormSubmit() {
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const submit = useCallback(async (task: () => Promise<void>) => {
    setSaving(true);
    setFormError(null);
    try {
      await task();
    } catch (error) {
      setFormError(userMessage(error));
    } finally {
      setSaving(false);
    }
  }, []);

  return { saving, formError, setFormError, submit };
}
