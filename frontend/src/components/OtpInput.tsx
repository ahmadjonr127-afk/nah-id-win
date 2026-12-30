import { useRef } from "react";

interface OtpInputProps {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  error?: boolean;
}

export function OtpInput({ value, onChange, disabled, error }: OtpInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || "");

  const updateAt = (index: number, char: string) => {
    const clean = char.replace(/\D/g, "");
    if (!clean) {
      const next = digits.slice();
      next[index] = "";
      onChange(next.join(""));
      return;
    }
    const next = digits.slice();
    if (clean.length > 1) {
      // Handle pasted code
      for (let i = 0; i < 6 && i < clean.length; i++) {
        next[i] = clean[i];
      }
      onChange(next.join(""));
      const focusIdx = Math.min(5, clean.length);
      inputsRef.current[focusIdx]?.focus();
      return;
    }
    next[index] = clean[0];
    onChange(next.join(""));
    if (index < 5) inputsRef.current[index + 1]?.focus();
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    onChange(pasted);
    inputsRef.current[Math.min(5, pasted.length)]?.focus();
  };

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-2.5">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            inputsRef.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          disabled={disabled}
          value={d}
          onPaste={handlePaste}
          onChange={(e) => updateAt(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          className={`w-11 h-12 sm:w-12 sm:h-14 text-center text-xl font-extrabold font-mono-num rounded-xl border-2 bg-canvas text-ink transition-all focus:scale-105 ${
            error
              ? "border-crimson text-crimson focus:border-crimson"
              : d
              ? "border-primary bg-primary/5"
              : "border-line hover:border-primary/40"
          }`}
        />
      ))}
    </div>
  );
}
