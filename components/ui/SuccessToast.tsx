'use client';

import { Check, X } from 'lucide-react';

interface SuccessToastProps {
  title: string;
  subtitle: string;
  onClose: () => void;
  closeTitle?: string;
}

/**
 * Floating green success toast notification used in Record Conversation views.
 */
export function SuccessToast({
  title,
  subtitle,
  onClose,
  closeTitle = 'Click to close',
}: SuccessToastProps) {
  return (
    <div
      role="status"
      onClick={onClose}
      className="fixed top-6 right-6 z-[100] max-w-md bg-[#f2fef8] text-[#047857] text-xs font-semibold px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 animate-in slide-in-from-top-3 duration-200 cursor-pointer select-none border border-[#a7f3d0]"
      title={closeTitle}
    >
      <div className="w-6 h-6 rounded-full bg-[#d1fae5] text-[#047857] flex items-center justify-center shrink-0">
        <Check size={14} className="text-[#047857] stroke-[3]" />
      </div>
      <div className="flex flex-col min-w-0">
        {title && (
          <span className="font-bold text-[#064e3b] text-xs">
            {title}
          </span>
        )}
        <span
          className={`${
            title ? 'text-[11px] font-normal' : 'text-xs font-semibold'
          } text-[#047857] break-words [overflow-wrap:anywhere]`}
        >
          {subtitle}
        </span>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="ml-2 text-[#047857]/60 hover:text-[#064e3b] p-1 transition-colors cursor-pointer"
      >
        <X size={14} />
      </button>
    </div>
  );
}
