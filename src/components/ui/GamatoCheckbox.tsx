import React, { useId } from "react";
import { Check } from "lucide-react";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";

/**
 * GamatoCheckbox — engine checkbox kustom bermerek Gamato Piranti.
 * Menggantikan `<input type="checkbox">` bawaan browser dengan kotak & centang SVG buatan sendiri.
 */
export function GamatoCheckbox({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled,
  className,
  testId,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  /** Nama aksesibel bila tidak ada `label` yang terlihat. */
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  testId?: string;
}) {
  // `<label>` tidak bisa melabeli <span role="checkbox"> secara otomatis → hubungkan lewat aria-labelledby.
  const labelId = useId();
  const box = (
    <span
      role="checkbox"
      data-testid={testId}
      aria-labelledby={label ? labelId : undefined}
      aria-label={label ? undefined : ariaLabel ?? tr("Pilihan")}
      aria-checked={checked}
      tabIndex={disabled ? -1 : 0}
      onClick={() => !disabled && onChange(!checked)}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onChange(!checked);
        }
      }}
      className={cn(
        "inline-flex items-center justify-center w-[18px] h-[18px] rounded-md border-2 shrink-0 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40",
        checked ? "bg-indigo-600 border-indigo-600" : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 hover:border-indigo-400",
        disabled && "opacity-50 cursor-not-allowed pointer-events-none"
      )}
    >
      <Check className={cn("w-3 h-3 text-white transition-transform", checked ? "scale-100" : "scale-0")} strokeWidth={3} />
    </span>
  );

  if (!label) return <span className={className}>{box}</span>;

  return (
    <label
      // Klik pada TEKS label juga mengubah centang (span role="checkbox" bukan elemen yang bisa di-label oleh browser,
      // jadi sebelumnya hanya kotak 18px yang responsif). Klik pada kotaknya sendiri sudah ditangani di atas.
      onClick={(e) => {
        if (disabled) return;
        if ((e.target as HTMLElement).closest('[role="checkbox"]')) return;
        onChange(!checked);
      }}
      className={cn("flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 cursor-pointer select-none", disabled && "cursor-not-allowed text-slate-500 dark:text-slate-400", className)}
    >
      {box}
      <span id={labelId}>{label}</span>
    </label>
  );
}
