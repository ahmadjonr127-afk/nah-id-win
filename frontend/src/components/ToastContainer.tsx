import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertTriangle, Info, X, XCircle } from "lucide-react";
import { useShopStore } from "../stores/useShopStore";

export function ToastContainer() {
  const toasts = useShopStore((s) => s.toasts);
  const dismiss = useShopStore((s) => s.dismissToast);

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 z-[80] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon =
            t.variant === "success"
              ? CheckCircle2
              : t.variant === "error"
              ? XCircle
              : t.variant === "warning"
              ? AlertTriangle
              : Info;
          const color =
            t.variant === "success"
              ? "text-pine border-pine/30"
              : t.variant === "error"
              ? "text-crimson border-crimson/30"
              : t.variant === "warning"
              ? "text-gold border-gold/30"
              : "text-primary border-primary/30";
          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, scale: 0.95 }}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl bg-surface border ${color} p-3.5 shadow-xl`}
            >
              <Icon className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-ink">{t.title}</p>
                {t.description && (
                  <p className="text-xs text-ink-secondary mt-0.5 leading-snug">{t.description}</p>
                )}
              </div>
              <button
                onClick={() => dismiss(t.id)}
                className="text-ink-secondary hover:text-ink p-0.5"
                aria-label="Close notification"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
