import {
  AlertCircle,
  ArrowLeftRight,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  Upload,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { InspectorPanel, type HistoryEntry } from './components/InspectorPanel';
import { MetricsStrip } from './components/MetricsStrip';
import {
  SAMPLE_PRESETS,
  benchmarkLevels,
  compressText,
  decompressBytes,
  decompressPayload,
  formatBytes,
  formatEncodedOutput,
  type CompressionFormat,
  type CompressionLevel,
  type DecompressFormat,
  type EncodedFormat,
} from './lib/zlibUtils';

const LEVEL_LABELS: Record<CompressionLevel, string> = {
  0: '0 (Store)',
  1: '1 (Fastest)',
  2: '2',
  3: '3 (Fast)',
  4: '4',
  5: '5',
  6: '6 (Default)',
  7: '7',
  8: '8',
  9: '9 (Best)',
};

const FAQS = [
  {
    q: 'Is my data uploaded to a server?',
    a: 'No. Compression and decompression run entirely in your browser using pako, so text and files never leave your device.',
  },
  {
    q: 'What is the difference between zlib and gzip?',
    a: 'Both wrap DEFLATE data. Zlib uses a 2-byte header and an Adler-32 checksum, while gzip uses a 10-byte header with optional metadata and a CRC-32 checksum. Gzip is common for files and HTTP, zlib for in-app streams.',
  },
  {
    q: 'Which compression level should I use?',
    a: 'Level 6 is the usual default balance. Level 9 gives the smallest output but is slower, and level 1 is fastest. The level matrix shows the exact size for every level on your input.',
  },
  {
    q: 'Why does decompression fail with an incorrect header check?',
    a: 'The selected format does not match the data. Try raw deflate if there is no header, gzip if the bytes start with 1F 8B, or zlib if they start with 78.',
  },
  {
    q: 'How is the compression ratio calculated?',
    a: 'The ratio is the original UTF-8 byte size divided by the compressed byte size, so higher means better compression. Space savings is shown as a percentage of the original size.',
  },
];

export default function App() {
  const [mode, setMode] = useState<'compress' | 'decompress'>('compress');
  const [compressFormat, setCompressFormat] = useState<CompressionFormat>('zlib');
  const [decompressFormat, setDecompressFormat] = useState<DecompressFormat>('auto');
  const [level, setLevel] = useState<CompressionLevel>(6);
  const [encoding, setEncoding] = useState<EncodedFormat>('base64');

  const [plainInput, setPlainInput] = useState<string>(SAMPLE_PRESETS[0].text);
  const [encodedInput, setEncodedInput] = useState<string>('');
  const [binaryError, setBinaryError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [roundTripVerified, setRoundTripVerified] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const compressionOutcome = useMemo(() => {
    if (mode !== 'compress') return null;
    return compressText(plainInput, compressFormat, level);
  }, [mode, plainInput, compressFormat, level]);

  const decompressionOutcome = useMemo(() => {
    if (mode !== 'decompress') return null;
    if (!encodedInput.trim()) {
      return { result: null, error: null };
    }
    try {
      const result = decompressPayload(encodedInput, encoding, decompressFormat);
      return { result, error: null };
    } catch (err) {
      return {
        result: null,
        error: err instanceof Error ? err.message : 'Unable to decompress payload.',
      };
    }
  }, [mode, encodedInput, encoding, decompressFormat]);

  const benchmarkData = useMemo(() => {
    if (mode !== 'compress' || !plainInput) {
      return { rows: [], skippedReason: null };
    }
    const byteLength = new TextEncoder().encode(plainInput).length;
    if (byteLength > 250_000) {
      return {
        rows: [],
        skippedReason: `Level comparison paused for inputs over 250 KB (current input is ${formatBytes(byteLength)}).`,
      };
    }
    return {
      rows: benchmarkLevels(plainInput, compressFormat),
      skippedReason: null,
    };
  }, [mode, plainInput, compressFormat]);

  const outputText = useMemo(() => {
    if (mode === 'compress' && compressionOutcome) {
      return formatEncodedOutput(compressionOutcome.bytes, encoding);
    }
    if (mode === 'decompress' && decompressionOutcome?.result) {
      return decompressionOutcome.result.text;
    }
    return '';
  }, [mode, compressionOutcome, decompressionOutcome, encoding]);

  const activeError =
    mode === 'decompress' ? binaryError ?? decompressionOutcome?.error ?? null : null;

  const activeMetrics = useMemo(() => {
    if (mode === 'compress' && compressionOutcome) {
      const m = compressionOutcome.metrics;
      return {
        originalBytes: m.originalBytes,
        originalChars: m.originalChars,
        compressedBytes: m.compressedBytes,
        ratio: m.compressionRatio,
        spaceSavingsPercent: m.spaceSavingsPercent,
        durationMs: m.durationMs,
        format: compressFormat,
        headerInfo: compressionOutcome.headerInfo,
      };
    }
    if (mode === 'decompress' && decompressionOutcome?.result) {
      const r = decompressionOutcome.result;
      return {
        originalBytes: r.outputBytes,
        originalChars: r.outputChars,
        compressedBytes: r.inputBytes,
        ratio: r.expansionRatio,
        spaceSavingsPercent: r.spaceSavingsPercent,
        durationMs: r.durationMs,
        format: r.detectedFormat,
        headerInfo: r.headerInfo,
      };
    }
    return {
      originalBytes: 0,
      originalChars: 0,
      compressedBytes: 0,
      ratio: 0,
      spaceSavingsPercent: 0,
      durationMs: 0,
      format: compressFormat,
      headerInfo: null,
    };
  }, [mode, compressionOutcome, decompressionOutcome, compressFormat]);

  const handleModeSwitch = useCallback(
    (nextMode: 'compress' | 'decompress') => {
      if (nextMode === mode) return;
      setBinaryError(null);
      setRoundTripVerified(false);
      if (nextMode === 'decompress' && !encodedInput.trim() && compressionOutcome) {
        setEncodedInput(formatEncodedOutput(compressionOutcome.bytes, encoding));
      }
      setMode(nextMode);
    },
    [mode, encodedInput, compressionOutcome, encoding]
  );

  const handleSwapOutputToInput = useCallback(() => {
    setBinaryError(null);
    if (mode === 'compress' && compressionOutcome) {
      const encoded = formatEncodedOutput(compressionOutcome.bytes, encoding);
      setEncodedInput(encoded);
      setDecompressFormat(compressFormat);
      setMode('decompress');
      setRoundTripVerified(true);
    } else if (mode === 'decompress' && decompressionOutcome?.result) {
      setPlainInput(decompressionOutcome.result.text);
      setCompressFormat(decompressionOutcome.result.detectedFormat);
      setMode('compress');
      setRoundTripVerified(false);
    }
  }, [mode, compressionOutcome, encoding, compressFormat, decompressionOutcome]);

  const handleCopyOutput = useCallback(async () => {
    if (!outputText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  }, [outputText]);

  const handleDownloadOutput = useCallback(() => {
    if (mode === 'compress' && compressionOutcome) {
      const copy = new Uint8Array(compressionOutcome.bytes);
      const blob = new Blob([copy], { type: 'application/octet-stream' });
      const ext =
        compressFormat === 'gzip'
          ? 'gz'
          : compressFormat === 'zlib'
            ? 'zlib'
            : 'deflate';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `payload.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    } else if (mode === 'decompress' && decompressionOutcome?.result) {
      const blob = new Blob([decompressionOutcome.result.text], {
        type: 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'decompressed.txt';
      a.click();
      URL.revokeObjectURL(url);
    }
  }, [mode, compressionOutcome, compressFormat, decompressionOutcome]);

  const handleFileUpload = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;

      setBinaryError(null);
      setRoundTripVerified(false);
      const isBinaryExtension = /\.(zlib|gz|zz|deflate|bin)$/i.test(file.name);

      if (isBinaryExtension) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        try {
          const decoded = decompressBytes(bytes, 'auto');
          setMode('decompress');
          setDecompressFormat(decoded.detectedFormat);
          setEncodedInput(formatEncodedOutput(bytes, encoding));
        } catch {
          setMode('decompress');
          setEncodedInput(formatEncodedOutput(bytes, encoding));
          setBinaryError(
            `File "${file.name}" could not be decompressed as zlib, gzip, or raw deflate.`
          );
        }
      } else if (mode === 'decompress') {
        const text = await file.text();
        setEncodedInput(text);
      } else {
        const text = await file.text();
        setPlainInput(text);
      }
    },
    [mode, encoding]
  );

  const handleSaveSnapshot = useCallback(() => {
    if (activeMetrics.originalBytes === 0 && activeMetrics.compressedBytes === 0) return;
    if (activeError) return;

    const previewSource =
      mode === 'compress' ? plainInput : decompressionOutcome?.result?.text ?? '';
    const cleanPreview = previewSource.replace(/\s+/g, ' ').trim().slice(0, 72) || '(empty)';

    const entry: HistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      mode,
      format: activeMetrics.format,
      level,
      originalBytes: activeMetrics.originalBytes,
      compressedBytes: activeMetrics.compressedBytes,
      ratio: activeMetrics.ratio,
      spaceSavingsPercent: activeMetrics.spaceSavingsPercent,
      preview: cleanPreview,
      sourceInput: mode === 'compress' ? plainInput : encodedInput,
    };

    setHistory((prev) => [entry, ...prev].slice(0, 20));
  }, [
    activeMetrics,
    activeError,
    mode,
    plainInput,
    encodedInput,
    level,
    decompressionOutcome,
  ]);

  const handleRestoreHistory = useCallback((entry: HistoryEntry) => {
    setBinaryError(null);
    setRoundTripVerified(false);
    setMode(entry.mode);
    if (entry.mode === 'compress') {
      setCompressFormat(entry.format);
      setLevel(entry.level);
      setPlainInput(entry.sourceInput);
    } else {
      setDecompressFormat(entry.format);
      setEncodedInput(entry.sourceInput);
    }
  }, []);

  const handleApplyPreset = useCallback((presetId: string) => {
    const found = SAMPLE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setBinaryError(null);
    setRoundTripVerified(false);
    setMode('compress');
    setPlainInput(found.text);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#workbench"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            Zlib Workbench
          </a>

          {/* Zone 2: Concise single-line text nav links */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#workbench"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Workbench
            </a>
            <a
              href="#metrics"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Ratio Metrics
            </a>
            <a
              href="#level-matrix"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Level Matrix
            </a>
            <a
              href="#header-inspector"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Header Inspector
            </a>
            <a
              href="#run-history"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Snapshots
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFileUpload}
              className="sr-only"
              aria-label="Upload text or compressed zlib file"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Upload File
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="workbench" className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-8 space-y-6">
        {/* Page Heading + Workspace Toolbar */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                Zlib, Gzip &amp; Deflate Compressor and Ratio Analyzer
              </h1>
              <p className="mt-1 text-sm text-slate-600 max-w-2xl">
                Compress UTF-8 text into RFC 1950 zlib, raw deflate, or gzip streams, inspect
                framing headers, and decompress encoded payloads back to plain text.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label htmlFor="preset-select" className="sr-only">
                Load sample text
              </label>
              <select
                id="preset-select"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleApplyPreset(e.target.value);
                    e.target.value = '';
                  }
                }}
                className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:border-slate-300 focus-visible:outline-2 focus-visible:outline-blue-700 cursor-pointer"
              >
                <option value="" disabled>
                  Load sample payload...
                </option>
                {SAMPLE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleSaveSnapshot}
                disabled={
                  Boolean(activeError) ||
                  (activeMetrics.originalBytes === 0 && activeMetrics.compressedBytes === 0)
                }
                className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-45 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                Save Snapshot
              </button>
            </div>
          </div>

          {/* Workspace Control Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {/* Segmented Mode Switch */}
              <div
                role="tablist"
                aria-label="Operation mode"
                className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'compress'}
                  onClick={() => handleModeSwitch('compress')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === 'compress'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Compress
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'decompress'}
                  onClick={() => handleModeSwitch('decompress')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === 'decompress'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Decompress
                </button>
              </div>

              {/* Format Selector */}
              <div className="flex items-center gap-2">
                <label htmlFor="format-select" className="text-xs font-medium text-slate-600">
                  Format
                </label>
                {mode === 'compress' ? (
                  <select
                    id="format-select"
                    value={compressFormat}
                    onChange={(e) => setCompressFormat(e.target.value as CompressionFormat)}
                    className="h-8 px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700 cursor-pointer"
                  >
                    <option value="zlib">Zlib (RFC 1950)</option>
                    <option value="deflate-raw">Deflate Raw (RFC 1951)</option>
                    <option value="gzip">Gzip (RFC 1952)</option>
                  </select>
                ) : (
                  <select
                    id="format-select"
                    value={decompressFormat}
                    onChange={(e) => setDecompressFormat(e.target.value as DecompressFormat)}
                    className="h-8 px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700 cursor-pointer"
                  >
                    <option value="auto">Auto-detect header</option>
                    <option value="zlib">Zlib (RFC 1950)</option>
                    <option value="deflate-raw">Deflate Raw (RFC 1951)</option>
                    <option value="gzip">Gzip (RFC 1952)</option>
                  </select>
                )}
              </div>

              {/* Encoding Selector */}
              <div className="flex items-center gap-2">
                <label htmlFor="encoding-select" className="text-xs font-medium text-slate-600">
                  {mode === 'compress' ? 'Output Encoding' : 'Input Encoding'}
                </label>
                <select
                  id="encoding-select"
                  value={encoding}
                  onChange={(e) => setEncoding(e.target.value as EncodedFormat)}
                  className="h-8 px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700 cursor-pointer"
                >
                  <option value="base64">Base64</option>
                  <option value="base64url">Base64 URL-Safe</option>
                  <option value="hex">Hexadecimal</option>
                  <option value="bytes">Byte Array [0–255]</option>
                </select>
              </div>
            </div>

            {/* Compression Level Slider (Compress mode) */}
            {mode === 'compress' ? (
              <div className="flex items-center gap-3">
                <label
                  htmlFor="level-slider"
                  className="text-xs font-medium text-slate-600 whitespace-nowrap"
                >
                  Level
                </label>
                <input
                  id="level-slider"
                  type="range"
                  min={0}
                  max={9}
                  step={1}
                  value={level}
                  onChange={(e) => setLevel(Number(e.target.value) as CompressionLevel)}
                  className="w-28 accent-blue-700 cursor-pointer"
                />
                <span className="text-xs font-mono tabular-nums font-medium text-slate-900 min-w-[82px]">
                  {LEVEL_LABELS[level]}
                </span>
              </div>
            ) : (
              <div className="text-xs text-slate-500">
                {decompressionOutcome?.result ? (
                  <span className="font-mono tabular-nums text-slate-700">
                    Detected container: {decompressionOutcome.result.detectedFormat}
                    {roundTripVerified ? ' · Round-trip verified' : ''}
                  </span>
                ) : (
                  <span>Paste Base64, Hex, or Byte Array payload to inflate</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 4-Column KPI Metrics Strip & Footprint Bar */}
        <div id="metrics">
          <MetricsStrip
            mode={mode}
            originalBytes={activeMetrics.originalBytes}
            originalChars={activeMetrics.originalChars}
            compressedBytes={activeMetrics.compressedBytes}
            ratio={activeMetrics.ratio}
            spaceSavingsPercent={activeMetrics.spaceSavingsPercent}
            durationMs={activeMetrics.durationMs}
            format={activeMetrics.format}
            headerInfo={activeMetrics.headerInfo}
            hasError={Boolean(activeError)}
          />
        </div>

        {/* Dual-Pane Workbench */}
        <section
          aria-label="Compression and decompression editor"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
        >
          {/* Left Pane: Input */}
          <div className="flex flex-col min-h-[340px]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  {mode === 'compress' ? 'Plain Text Input' : 'Compressed Payload Input'}
                </h2>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {mode === 'compress'
                    ? `${activeMetrics.originalBytes.toLocaleString()} B · UTF-8`
                    : `${encodedInput.trim().length.toLocaleString()} chars · ${encoding}`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBinaryError(null);
                    setRoundTripVerified(false);
                    if (mode === 'compress') {
                      setPlainInput('');
                    } else {
                      setEncodedInput('');
                    }
                  }}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            <textarea
              value={mode === 'compress' ? plainInput : encodedInput}
              onChange={(e) => {
                setBinaryError(null);
                setRoundTripVerified(false);
                if (mode === 'compress') {
                  setPlainInput(e.target.value);
                } else {
                  setEncodedInput(e.target.value);
                }
              }}
              spellCheck={false}
              placeholder={
                mode === 'compress'
                  ? 'Type or paste text to compress with zlib...'
                  : `Paste ${encoding} encoded zlib/deflate/gzip payload...`
              }
              aria-label={mode === 'compress' ? 'Plain text input' : 'Compressed payload input'}
              className="flex-1 w-full p-5 text-[13px] leading-relaxed font-mono text-slate-900 bg-white resize-y min-h-[290px] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 placeholder:text-slate-400"
            />
          </div>

          {/* Right Pane: Output */}
          <div className="flex flex-col min-h-[340px]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  {mode === 'compress' ? 'Compressed Output' : 'Decompressed Text'}
                </h2>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {activeError
                    ? 'Invalid stream'
                    : mode === 'compress'
                      ? `${encoding} · ${activeMetrics.compressedBytes.toLocaleString()} B`
                      : `${activeMetrics.originalBytes.toLocaleString()} B · UTF-8`}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSwapOutputToInput}
                  disabled={!outputText || Boolean(activeError)}
                  title={
                    mode === 'compress'
                      ? 'Send compressed output to Decompress mode to verify round-trip'
                      : 'Send decompressed text to Compress mode'
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40 disabled:pointer-events-none rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                  {mode === 'compress' ? 'Verify Decompress' : 'Re-compress'}
                </button>

                <button
                  type="button"
                  onClick={handleCopyOutput}
                  disabled={!outputText || Boolean(activeError)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 disabled:opacity-40 disabled:pointer-events-none rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      <span className="text-emerald-700">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadOutput}
                  disabled={!outputText || Boolean(activeError)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 disabled:opacity-40 disabled:pointer-events-none rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  {mode === 'compress' ? 'Binary' : 'Text'}
                </button>
              </div>
            </div>

            {activeError ? (
              <div className="flex-1 p-5 flex items-start">
                <div
                  role="alert"
                  className="w-full p-4 rounded-lg border border-red-200 bg-red-50/70 text-red-800 flex items-start gap-3 text-sm"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="font-semibold">Decompression failed</div>
                    <div className="mt-1 text-xs text-red-700 font-mono break-all">
                      {activeError}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <textarea
                readOnly
                value={outputText}
                spellCheck={false}
                placeholder={
                  mode === 'compress'
                    ? 'Compressed output will appear here...'
                    : 'Decompressed UTF-8 text will appear here...'
                }
                aria-label={mode === 'compress' ? 'Compressed output' : 'Decompressed text output'}
                className="flex-1 w-full p-5 text-[13px] leading-relaxed font-mono text-slate-800 bg-slate-50/30 resize-y min-h-[290px] focus:outline-none placeholder:text-slate-400"
              />
            )}
          </div>
        </section>

        {/* Level Matrix, Header Inspector, and Session History */}
        <InspectorPanel
          mode={mode}
          activeFormat={activeMetrics.format}
          activeLevel={level}
          onSelectLevel={setLevel}
          benchmarkRows={benchmarkData.rows}
          benchmarkSkippedReason={benchmarkData.skippedReason}
          headerInfo={activeMetrics.headerInfo}
          history={history}
          onRestoreHistory={handleRestoreHistory}
          onClearHistory={() => setHistory([])}
        />
        {/* Reference content: formats, how-to and FAQ (mirrored in index.html JSON-LD) */}
        <section
          aria-labelledby="guide-heading"
          className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-8 text-sm text-slate-700 leading-relaxed"
        >
          <div className="space-y-3">
            <h2 id="guide-heading" className="text-lg font-semibold text-slate-900">
              Zlib vs Gzip vs Deflate
            </h2>
            <p>
              All three formats use the same DEFLATE algorithm (LZ77 plus Huffman coding) and differ
              only in framing. <strong>Raw deflate</strong> (RFC 1951) is the bare compressed stream
              with no header or checksum. <strong>Zlib</strong> (RFC 1950) wraps deflate in a 2-byte
              header (usually <code className="font-mono">78 9C</code>) and appends an Adler-32
              checksum. <strong>Gzip</strong> (RFC 1952) adds a 10-byte header starting with{' '}
              <code className="font-mono">1F 8B</code>, optional metadata, and a CRC-32 plus original
              size trailer.
            </p>
          </div>
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-900">
              How to decompress zlib or base64 data
            </h2>
            <ol className="list-decimal pl-5 space-y-1">
              <li>Switch the workbench to Decompress mode.</li>
              <li>Paste the payload as base64 or hex, or upload the compressed file.</li>
              <li>Pick zlib, gzip, or raw deflate to match the stream framing.</li>
              <li>Read the decoded UTF-8 text and inspect the parsed header bytes.</li>
            </ol>
          </div>
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-900">Frequently asked questions</h2>
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {FAQS.map((faq) => (
                <details key={faq.q} className="group py-3">
                  <summary className="cursor-pointer font-medium text-slate-900 list-none flex justify-between gap-4">
                    {faq.q}
                    <span aria-hidden="true" className="text-slate-400 group-open:rotate-45 transition-transform">+</span>
                  </summary>
                  <p className="mt-2 text-slate-600">{faq.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1360px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Zlib Workbench · Client-side RFC 1950 (zlib), RFC 1951 (deflate), RFC 1952 (gzip)</span>
          <span>All compression and decompression runs locally in your browser</span>
        </div>
      </footer>
    </div>
  );
}
