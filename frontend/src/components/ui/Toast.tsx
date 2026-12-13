import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useI18n } from '../../i18n';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info' | 'warning';
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  const { t } = useI18n();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0 no-print"
    >
      {toasts.map((toast) => {
        const icon =
          toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-[#18A957] shrink-0" />
          ) : toast.tone === 'error' ? (
            <AlertTriangle className="h-4 w-4 text-[#D9534F] shrink-0" />
          ) : toast.tone === 'warning' ? (
            <AlertTriangle className="h-4 w-4 text-[#E6A23C] shrink-0" />
          ) : (
            <Info className="h-4 w-4 text-[#a599ff] shrink-0" />
          );

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-2xl bg-gradient-to-r from-[#26264f]/95 to-[#171b3c]/95 backdrop-blur-xl text-white border border-[#8e82e9]/35 px-4 py-3 shadow-[0_14px_34px_rgba(23,27,60,0.28),0_0_20px_rgba(119,105,216,0.18)] text-[13px]"
          >
            <div className="mt-0.5">{icon}</div>
            <p className="flex-1 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-[#b4bce0] hover:text-white cursor-pointer shrink-0 transition-colors"
              aria-label={t('ui.dismissNotification')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
