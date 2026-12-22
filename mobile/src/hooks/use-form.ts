import * as React from "react";
import type { z } from "zod";

/**
 * A small stand-in for react-hook-form + zodResolver (what the website's forms use):
 * values, per-field errors from the same zod schemas, a root error and submit state.
 */
export function useZodForm<S extends z.ZodTypeAny>(schema: S, defaults: z.input<S>) {
  type V = z.input<S>;
  type K = keyof V & string;
  const [values, setValues] = React.useState<V>(defaults);
  const [errors, setErrors] = React.useState<Partial<Record<K | "root", string>>>({});
  const [submitting, setSubmitting] = React.useState(false);
  const submitted = React.useRef(false);

  const validate = React.useCallback(
    (v: V) => {
      const r = schema.safeParse(v);
      if (r.success) return { ok: true as const, data: r.data as z.output<S>, errors: {} };
      const next: Partial<Record<K, string>> = {};
      for (const issue of r.error.issues) {
        const key = String(issue.path[0] ?? "root") as K;
        if (!next[key]) next[key] = issue.message;
      }
      return { ok: false as const, errors: next };
    },
    [schema],
  );

  const set = React.useCallback(
    <F extends K>(field: F, value: V[F]) => {
      setValues((prev) => {
        const next = { ...prev, [field]: value };
        // After the first submit, re-check as the person types (react-hook-form's default "onSubmit → onChange").
        if (submitted.current) setErrors((e) => ({ ...(validate(next).errors as Partial<Record<K | "root", string>>), root: e.root }));
        return next;
      });
    },
    [validate],
  );

  const setError = React.useCallback((field: K | "root", message: string | undefined) => setErrors((e) => ({ ...e, [field]: message })), []);

  const handleSubmit = React.useCallback(
    (fn: (data: z.output<S>) => Promise<void> | void, onInvalid?: (errors: Partial<Record<K, string>>) => void) => async () => {
      submitted.current = true;
      const r = validate(values);
      setErrors(r.errors);
      if (!r.ok) return onInvalid?.(r.errors);
      setSubmitting(true);
      try {
        await fn(r.data);
      } finally {
        setSubmitting(false);
      }
    },
    [validate, values],
  );

  /** Props for an <Input>: value, onChangeText and the invalid flag. */
  const field = <F extends K>(name: F) => ({
    value: (values[name] ?? "") as unknown as string,
    onChangeText: (t: string) => set(name, t as V[F]),
    invalid: !!errors[name],
  });

  return { values, errors, set, setError, setValues, handleSubmit, submitting, field };
}
