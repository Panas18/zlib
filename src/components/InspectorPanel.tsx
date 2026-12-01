import { RotateCcw, Trash2 } from 'lucide-react';
import type {
  CompressionFormat,
  CompressionLevel,
  LevelBenchmarkRow,
  ZlibHeaderInfo,
} from '../lib/zlibUtils';
import { formatBytes } from '../lib/zlibUtils';

export interface HistoryEntry {
  id: string;
  timestamp: string;
  mode: 'compress' | 'decompress';
  format: CompressionFormat;
  level: CompressionLevel;
  originalBytes: number;
  compressedBytes: number;
  ratio: number;
  spaceSavingsPercent: number;
  preview: string;
  sourceInput: string;
}

interface InspectorPanelProps {
  mode: 'compress' | 'decompress';
  activeFormat: CompressionFormat;
  activeLevel: CompressionLevel;
  onSelectLevel: (level: CompressionLevel) => void;
  benchmarkRows: LevelBenchmarkRow[];
  benchmarkSkippedReason: string | null;
  headerInfo: ZlibHeaderInfo | null;
  history: HistoryEntry[];
  onRestoreHistory: (entry: HistoryEntry) => void;
  onClearHistory: () => void;
}

export function InspectorPanel({
  mode,
  activeFormat,
  activeLevel,
  onSelectLevel,
  benchmarkRows,
  benchmarkSkippedReason,
  headerInfo,
  history,
  onRestoreHistory,
  onClearHistory,
}: InspectorPanelProps) {
  return (
    <div className="space-y-8">
      {/* Row 1: Level Benchmark Matrix + Header Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Level Matrix */}
        <section
          id="level-matrix"
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Compression Level Comparison
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live {activeFormat} output across deflate effort levels. Click a row to apply.
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              Active level: {activeLevel}
            </span>
          </div>

          {mode === 'decompress' ? (
            <div className="p-6 text-sm text-slate-500 flex-1 flex items-center justify-center text-center">
              Level comparison applies in Compress mode. Switch to Compress or swap your
              decompressed text to compare effort levels.
            </div>
          ) : benchmarkSkippedReason ? (
            <div className="p-6 text-sm text-slate-500 flex-1 flex items-center justify-center text-center">
              {benchmarkSkippedReason}
            </div>
          ) : benchmarkRows.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 flex-1 flex items-center justify-center text-center">
              Enter source text above to compare byte counts and ratios across levels 0 through 9.
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-5">Level</th>
                    <th className="py-2.5 px-4 text-right">Output</th>
                    <th className="py-2.5 px-4 text-right">Ratio</th>
                    <th className="py-2.5 px-4 text-right">Savings</th>
                    <th className="py-2.5 px-4 text-right">vs Default (6)</th>
                    <th className="py-2.5 px-5 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {benchmarkRows.map((row) => {
                    const isSelected = row.level === activeLevel;
                    return (
                      <tr
                        key={row.level}
                        onClick={() => onSelectLevel(row.level)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 text-slate-900'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <td className="py-2.5 px-5 font-medium whitespace-nowrap">
                          <span className="inline-flex items-center gap-2">
                            <span
                              className={`font-mono tabular-nums ${
                                isSelected ? 'text-blue-700 font-semibold' : 'text-slate-900'
                              }`}
                            >
                              {row.label}
                            </span>
                            {isSelected && (
                              <span className="text-[11px] font-medium text-blue-700">
                                Active
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          {row.compressedBytes.toLocaleString()} B
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          {row.compressionRatio.toFixed(2)}:1
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                            row.spaceSavingsPercent > 0
                              ? 'text-emerald-700'
                              : row.spaceSavingsPercent < 0
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {row.spaceSavingsPercent > 0 ? '+' : ''}
                          {row.spaceSavingsPercent.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-500">
                          {row.deltaFromDefault === 0
                            ? '0 B'
                            : `${row.deltaFromDefault > 0 ? '+' : ''}${row.deltaFromDefault} B`}
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums whitespace-nowrap text-slate-500">
                          {row.durationMs.toFixed(2)} ms
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Header & Stream Structure Inspector */}
        <section
          id="header-inspector"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Stream Header &amp; Checksum
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                RFC container framing bytes decoded from the active stream.
              </p>
            </div>
          </div>

          {!headerInfo ? (
            <div className="p-6 text-sm text-slate-500 flex-1 flex items-center justify-center text-center">
              Header metadata appears once a valid compressed stream is present.
            </div>
          ) : (
            <div className="flex-1 divide-y divide-slate-100">
              <div className="px-5 py-3 bg-slate-50/70 grid grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Header</div>
                  <div className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 truncate">
                    {headerInfo.headerBytesHex}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Payload</div>
                  <div className="mt-0.5 font-mono tabular-nums font-medium text-slate-900">
                    {headerInfo.payloadByteCount.toLocaleString()} B
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Trailer</div>
                  <div className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 truncate">
                    {headerInfo.trailerBytesHex}
                  </div>
                </div>
              </div>

              <dl className="divide-y divide-slate-100">
                {headerInfo.details.map((item) => (
                  <div
                    key={item.label}
                    className="px-5 py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <dt className="text-slate-500 shrink-0">{item.label}</dt>
                    <dd className="font-mono tabular-nums text-slate-900 text-right truncate">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </section>
      </div>

      {/* Row 2: Run History Log */}
      <section
        id="run-history"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Session Snapshots</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Saved compression and decompression runs from this session.
            </p>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Clear History
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-slate-500">
            No snapshots saved yet. Click <span className="font-medium text-slate-700">Save Snapshot</span> in
            the toolbar to record a benchmark entry.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Time</th>
                  <th className="py-2.5 px-4">Operation</th>
                  <th className="py-2.5 px-4">Payload Preview</th>
                  <th className="py-2.5 px-4 text-right">Original</th>
                  <th className="py-2.5 px-4 text-right">Compressed</th>
                  <th className="py-2.5 px-4 text-right">Ratio</th>
                  <th className="py-2.5 px-4 text-right">Savings</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {history.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {entry.timestamp}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {entry.mode === 'compress' ? 'Compress' : 'Decompress'} · {entry.format}
                      {entry.mode === 'compress' ? ` · L${entry.level}` : ''}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 max-w-xs truncate">
                      {entry.preview}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBytes(entry.originalBytes)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatBytes(entry.compressedBytes)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {entry.ratio.toFixed(2)}:1
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                        entry.spaceSavingsPercent > 0
                          ? 'text-emerald-700'
                          : entry.spaceSavingsPercent < 0
                            ? 'text-amber-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {entry.spaceSavingsPercent > 0 ? '+' : ''}
                      {entry.spaceSavingsPercent.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onRestoreHistory(entry)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Load
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
