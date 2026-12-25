import { useId, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2, UploadCloud } from 'lucide-react';
import {
  compressImageFile,
  formatFileSizeKb,
  type CompressImageOptions,
} from '../../lib/imageUpload';
import { safeImageUrl } from '../../lib/constants';

interface ImageUploadFieldProps {
  label: string;
  helperText?: string;
  value: string;
  onChange: (nextDataUrl: string) => void;
  options: CompressImageOptions;
  variant?: 'square' | 'circle' | 'landscape';
  emptyLabel?: string;
  disabled?: boolean;
}

export function ImageUploadField({
  label,
  helperText,
  value,
  onChange,
  options,
  variant = 'landscape',
  emptyLabel = 'Unggah Gambar',
  disabled = false,
}: ImageUploadFieldProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoText, setInfoText] = useState('');

  const previewUrl = safeImageUrl(value);

  const handleFile = async (file: File | undefined | null) => {
    if (!file || disabled) return;
    setErrorMsg('');
    setInfoText('');
    setProcessing(true);
    try {
      const result = await compressImageFile(file, options);
      onChange(result.dataUrl);
      setInfoText(`Siap disimpan · ${result.width}×${result.height}px (${formatFileSizeKb(result.approxBytes)})`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gambar gagal diproses.');
    } finally {
      setProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const previewBoxClass =
    variant === 'circle'
      ? 'w-20 h-20 rounded-full shrink-0'
      : variant === 'square'
        ? 'w-24 h-24 rounded-2xl shrink-0'
        : 'w-28 h-20 rounded-xl shrink-0';

  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-xs font-medium text-[#52635B]">
        {label}
      </label>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          void handleFile(dropped);
        }}
        className={`flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 rounded-2xl border border-dashed transition-colors ${
          dragging
            ? 'border-[#00704A] bg-[#EAF4EF]'
            : 'border-[#C6D5CC] bg-[#F6F9F7]'
        }`}
      >
        <div
          className={`${previewBoxClass} overflow-hidden border border-[#DCE5DF] bg-white flex items-center justify-center relative`}
        >
          {processing ? (
            <Loader2 className="w-5 h-5 text-[#00704A] animate-spin" />
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt={label}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-[#7A8B83] px-2 text-center">
              <ImagePlus className="w-5 h-5 mb-0.5" />
              <span className="text-[10px] leading-tight">Kosong</span>
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={disabled || processing}
            onChange={(e) => void handleFile(e.target.files?.[0])}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled || processing}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#00704A] text-white text-xs font-bold hover:bg-[#005A3B] transition-colors disabled:opacity-60"
            >
              {processing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UploadCloud className="w-3.5 h-3.5" />
              )}
              {processing
                ? 'Memproses...'
                : previewUrl
                  ? 'Ganti Gambar'
                  : emptyLabel}
            </button>

            {previewUrl && (
              <button
                type="button"
                disabled={disabled || processing}
                onClick={() => {
                  onChange('');
                  setInfoText('');
                  setErrorMsg('');
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-white border border-[#DCE5DF] text-xs font-semibold text-[#B42318] hover:bg-[#FDECEC] transition-colors disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus
              </button>
            )}
          </div>

          {helperText && (
            <p className="text-[11px] text-[#52635B] leading-relaxed">{helperText}</p>
          )}
          {infoText && (
            <p className="text-[11px] font-medium text-[#00704A]">{infoText}</p>
          )}
          {errorMsg && (
            <p className="text-[11px] font-medium text-[#B42318]">{errorMsg}</p>
          )}
        </div>
      </div>
    </div>
  );
}
