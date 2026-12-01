import type { CompressionFormat, ZlibHeaderInfo } from '../lib/zlibUtils';
import { formatBytes } from '../lib/zlibUtils';

interface MetricsStripProps {
  mode: 'compress' | 'decompress';
  originalBytes: number;
  originalChars: number;
  compressedBytes: number;
  ratio: number;
  spaceSavingsPercent: number;
  durationMs: number;
  format: CompressionFormat;
  headerInfo: ZlibHeaderInfo | null;
  hasError: boolean;
}

export function MetricsStrip({
  mode,
  originalBytes,
  originalChars,
  compressedBytes,
  ratio,
  spaceSavingsPercent,
  durationMs,
  format,
  headerInfo,
  hasError,
}: MetricsStripProps) {
  const isEmpty = mode === 'compress' ? originalBytes === 0 : compressedBytes === 0;
  const savedBytes = originalBytes - compressedBytes;
  const isExpanded = !isEmpty && !hasError && savedBytes < 0;
  const isSaved = !isEmpty && !hasError && savedBytes > 0;

  const compressedWidthPct =
    originalBytes > 0 && !hasError
      ? Math.min(100, Math.max(1.5, (compressedBytes / originalBytes) * 100))
      : 0;

  const headerPctOfBar =
    compressedBytes > 0 && headerInfo
      ? (headerInfo.headerByteCount / compressedBytes) * 100
      : 0;
  const trailerPctOfBar =
    compressedBytes > 0 && headerInfo
      ? (headerInfo.trailerByteCount / compressedBytes) * 100
      : 0;
  const payloadPctOfBar = Math.max(0, 100 - headerPctOfBar - trailerPctOfBar);

  return (
    <section
      aria-label="Compression ratio and byte metrics"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        {/* Metric 1: Original Size */}
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            {mode === 'compress' ? 'Original Input Size' : 'Decompressed Text Size'}
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {hasError && mode === 'decompress' ? '—' : formatBytes(originalBytes)}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {hasError && mode === 'decompress'
              ? 'Awaiting valid stream'
              : `${originalBytes.toLocaleString()} bytes · ${originalChars.toLocaleString()} chars`}
          </div>
        </div>

        {/* Metric 2: Compressed Size */}
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            {mode === 'compress' ? 'Compressed Output Size' : 'Compressed Input Size'}
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {formatBytes(compressedBytes)}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {headerInfo
              ? `${compressedBytes.toLocaleString()} bytes · ${headerInfo.headerByteCount + headerInfo.trailerByteCount} B wrapper`
              : `${compressedBytes.toLocaleString()} bytes`}
          </div>
        </div>

        {/* Metric 3: Compression Ratio */}
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Compression Ratio</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {isEmpty || hasError ? '—' : `${ratio.toFixed(2)} : 1`}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {isEmpty || hasError
              ? 'No active payload'
              : `${((compressedBytes / Math.max(1, originalBytes)) * 100).toFixed(1)}% of original · ${durationMs.toFixed(2)} ms`}
          </div>
        </div>

        {/* Metric 4: Space Savings */}
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Space Savings</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-2xl font-semibold tracking-tight font-mono tabular-nums ${
                isEmpty || hasError
                  ? 'text-slate-400'
                  : isSaved
                    ? 'text-emerald-700'
                    : isExpanded
                      ? 'text-amber-700'
                      : 'text-slate-900'
              }`}
            >
              {isEmpty || hasError
                ? '—'
                : `${spaceSavingsPercent > 0 ? '+' : ''}${spaceSavingsPercent.toFixed(1)}%`}
            </span>
          </div>
          <div
            className={`mt-1 text-xs font-mono tabular-nums ${
              isEmpty || hasError
                ? 'text-slate-500'
                : isSaved
                  ? 'text-emerald-700'
                  : isExpanded
                    ? 'text-amber-700'
                    : 'text-slate-500'
            }`}
          >
            {isEmpty
              ? 'Enter text to measure savings'
              : hasError
                ? 'Decode error'
                : isSaved
                  ? `Saved ${formatBytes(savedBytes)} (${savedBytes.toLocaleString()} B)`
                  : isExpanded
                    ? `Overhead +${formatBytes(Math.abs(savedBytes))} (short input)`
                    : 'Zero net byte change'}
          </div>
        </div>
      </div>

      {/* Visual Footprint Comparison Bar */}
      <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-200 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-medium text-slate-700">
            Byte Footprint Comparison ({format.toUpperCase()})
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-[11px] text-slate-500">
            <span>Original: {originalBytes.toLocaleString()} B (100%)</span>
            <span aria-hidden="true">·</span>
            <span>
              Compressed: {compressedBytes.toLocaleString()} B (
              {originalBytes > 0 && !hasError
                ? `${((compressedBytes / originalBytes) * 100).toFixed(1)}%`
                : '0%'}
              )
            </span>
          </div>
        </div>

        <div
          className="h-2.5 w-full rounded-sm bg-slate-200 overflow-hidden flex"
          role="img"
          aria-label={`Compressed size is ${
            originalBytes > 0 && !hasError
              ? ((compressedBytes / originalBytes) * 100).toFixed(1)
              : 0
          } percent of original size`}
        >
          {!isEmpty && !hasError && (
            <div
              className="h-full flex transition-all duration-150 ease-out"
              style={{ width: `${compressedWidthPct}%` }}
            >
              {headerPctOfBar > 0 && (
                <div
                  className="h-full bg-slate-600"
                  style={{ width: `${headerPctOfBar}%` }}
                  title={`Header: ${headerInfo?.headerByteCount ?? 0} bytes`}
                />
              )}
              <div
                className={`h-full ${isExpanded ? 'bg-amber-600' : 'bg-blue-700'}`}
                style={{ width: `${payloadPctOfBar}%` }}
                title={`Compressed deflate payload: ${headerInfo?.payloadByteCount ?? compressedBytes} bytes`}
              />
              {trailerPctOfBar > 0 && (
                <div
                  className="h-full bg-slate-500"
                  style={{ width: `${trailerPctOfBar}%` }}
                  title={`Checksum trailer: ${headerInfo?.trailerByteCount ?? 0} bytes`}
                />
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-blue-700" />
              Deflate stream
            </span>
            {headerInfo && headerInfo.headerByteCount > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-slate-600" />
                Container header ({headerInfo.headerByteCount} B)
              </span>
            )}
            {headerInfo && headerInfo.trailerByteCount > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-slate-500" />
                Checksum trailer ({headerInfo.trailerByteCount} B)
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-slate-200 border border-slate-300" />
              Saved space
            </span>
          </div>
          {isExpanded && (
            <span className="text-amber-700 font-medium">
              Compressed stream exceeds original length due to container header &amp; checksum overhead
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
