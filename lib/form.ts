export function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

export function optionalNumber(form: FormData, name: string, maximum: number, decimals = false) {
  const value = field(form, name);
  if (!value) return null;
  const pattern = decimals ? /^\d+(\.\d{1,4})?$/ : /^\d+$/;
  const number = Number(value);
  return pattern.test(value) && Number.isFinite(number) && number <= maximum ? number : NaN;
}

export type FormResult = { error?: string; success?: string } | null;
