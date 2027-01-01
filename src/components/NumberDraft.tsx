/**
 * A number field that lets a person type: a value outside the limits is not forced on every key (typing "12" into a field with a lowest of 5 would otherwise become 5 at the "1").
 * A value inside the limits is applied as it is typed; anything else waits until the field is left or Enter is pressed, and is then kept inside the limits.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "min" | "max" | "type"> & { value: number; min?: number; max?: number; onCommit: (value: number) => void };

export function NumberDraft({ value, min, max, onCommit, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const inside = (next: number) => (min === undefined || next >= min) && (max === undefined || next <= max);
  const finish = () => {
    if (draft === null) return;
    const next = Number(draft);
    if (draft.trim() !== "" && Number.isFinite(next)) {
      const kept = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, next));
      if (kept !== value) onCommit(kept);
    }
    setDraft(null);
  };
  return <input {...rest} type="number" min={min} max={max} value={draft ?? (Number.isFinite(value) ? value : 0)}
    onChange={event => {
      const text = event.target.value, next = Number(text);
      setDraft(text);
      if (text !== "" && Number.isFinite(next) && inside(next) && next !== value) onCommit(next);
    }}
    onBlur={finish}
    onKeyDown={event => { if (event.key === "Enter") finish(); }} />;
}
