import { useEffect, useState } from "react";

interface NumberFieldProps {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
}

// Number box that can be cleared while typing. The raw text is kept locally so an
// empty box stays empty (no forced "0"); the value is clamped to min/max on blur.
export function NumberField({ value, onChange, min, max, step }: NumberFieldProps) {
  const [text, setText] = useState(String(value));

  // follow outside changes (e.g. values extracted from the chat intake)
  useEffect(() => {
    setText((t) => (t !== "" && Number(t) === value ? t : String(value)));
  }, [value]);

  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));

  return (
    <input
      type="number"
      inputMode="numeric"
      value={text}
      min={min}
      max={max}
      step={step}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value !== "" && Number.isFinite(Number(e.target.value))) onChange(Number(e.target.value));
      }}
      onBlur={() => {
        const n = text === "" ? (min ?? 0) : clamp(Number(text));
        setText(String(n));
        onChange(n);
      }}
    />
  );
}
