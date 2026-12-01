import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  X,
  CheckCircle2,
  Calendar,
  Layers,
  Sparkles,
  RefreshCw,
  Info,
  ShieldCheck,
  Check,
} from 'lucide-react';
import api from '../../api/axios';

const FY_MONTHS = [
  { value: '2026-04', label: 'April 2026 (Month 1)' },
  { value: '2026-05', label: 'May 2026 (Month 2)' },
  { value: '2026-06', label: 'June 2026 (Month 3)' },
  { value: '2026-07', label: 'July 2026 (Audited Q1 Baseline)' },
  { value: '2026-08', label: 'August 2026' },
  { value: '2026-09', label: 'September 2026' },
  { value: '2026-10', label: 'October 2026' },
  { value: '2026-11', label: 'November 2026 (Live Portal YTD)' },
  { value: '2026-12', label: 'December 2026' },
  { value: '2027-01', label: 'January 2027' },
  { value: '2027-02', label: 'February 2027' },
  { value: '2027-03', label: 'March 2027 (Full FY Close)' },
];

export default function MasterExcelExportModal({ isOpen, onClose }) {
  const [fyStartYear, setFyStartYear] = useState(2026);
  const [month, setMonth] = useState('2026-07');
  const [filterMode, setFilterMode] = useState('single'); // 'single' | 'cumulative'
  const [includeSizes, setIncludeSizes] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleDownload = async () => {
    try {
      setDownloading(true);
      setError('');
      const params = new URLSearchParams({
        fy_start_year: String(fyStartYear),
        month: month,
        filter_mode: filterMode,
        include_sizes: String(includeSizes),
      });

      const res = await api.get(`/api/reports/master-review-excel?${params.toString()}`, {
        responseType: 'blob',
        timeout: 180000,
      });

      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;

      // Read filename from Content-Disposition header
      let downloadFilename = '';
      const disposition = res.headers && (res.headers['content-disposition'] || res.headers['Content-Disposition']);
      if (disposition && disposition.indexOf('filename=') !== -1) {
        const matches = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
        if (matches && matches[1]) {
          downloadFilename = matches[1].replace(/['"]/g, '');
        }
      }

      if (!downloadFilename) {
        const selectedObj = FY_MONTHS.find((m) => m.value === month);
        const mName = selectedObj ? selectedObj.label.split(' ')[0] : month;
        const modeTag = filterMode === 'single' ? 'single' : 'upto';
        const sizeTag = includeSizes ? 'sizes' : 'items';
        downloadFilename = `Review-Uniform_Report_FY26-27_${mName}_${modeTag}_${sizeTag}.xlsx`;
      }

      a.download = downloadFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      onClose();
    } catch (err) {
      console.error('Master Excel download error:', err);
      let errMsg = 'Failed to generate Master 26-Sheet Excel. Please verify server connection.';
      if (err.code === 'ECONNABORTED') {
        errMsg = 'Request timed out while generating file. Please try again.';
      } else if (!err.response) {
        errMsg = 'Backend server is unreachable on http://127.0.0.1:8000. Please start uvicorn backend server.';
      } else if (err.response && err.response.data) {
        if (err.response.data instanceof Blob) {
          try {
            const text = await err.response.data.text();
            const json = JSON.parse(text);
            if (json.detail) errMsg = json.detail;
          } catch (_) {}
        } else if (err.response.data.detail) {
          errMsg = err.response.data.detail;
        }
      }
      setError(errMsg);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-slate-900 text-white p-5 flex items-start justify-between relative">
          <div className="flex items-center gap-3">
            <span className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30">
              <FileSpreadsheet className="w-6 h-6" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">
                  Master 26-Sheet Review Excel
                </h3>
                <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold rounded-full">
                  100% Live DB
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Exact company workbook generated live with cross-sheet formulas
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={downloading}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-6 space-y-5 text-xs text-slate-700 overflow-y-auto max-h-[75vh]">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{error}</span>
            </div>
          )}

          {/* Configuration Grid */}
          <div className="space-y-4">
            {/* 1. Financial Year */}
            <div className="flex flex-col gap-1.5">
              <label className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                Financial Year (FY)
              </label>
              <select
                value={fyStartYear}
                onChange={(e) => setFyStartYear(Number(e.target.value))}
                className="bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              >
                <option value={2026}>FY 2026-27 (Current Financial Year)</option>
                <option value={2025}>FY 2025-26 (Previous Financial Year)</option>
              </select>
            </div>

            {/* 2. Month Filter Mode Toggle */}
            <div className="flex flex-col gap-1.5">
              <label className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-500" />
                Month Filter Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFilterMode('single')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col gap-0.5 ${
                    filterMode === 'single'
                      ? 'border-emerald-600 bg-emerald-50/60 text-emerald-950 font-semibold shadow-xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-1 text-xs">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${
                        filterMode === 'single' ? 'text-emerald-600' : 'text-slate-300'
                      }`}
                    />
                    Selected Month Only
                  </span>
                  <span className="text-[10px] text-slate-500 font-normal">
                    Output ONLY the selected month block
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setFilterMode('cumulative')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col gap-0.5 ${
                    filterMode === 'cumulative'
                      ? 'border-emerald-600 bg-emerald-50/60 text-emerald-950 font-semibold shadow-xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-1 text-xs">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${
                        filterMode === 'cumulative' ? 'text-emerald-600' : 'text-slate-300'
                      }`}
                    />
                    Apr to Selected (Cumulative)
                  </span>
                  <span className="text-[10px] text-slate-500 font-normal">
                    All months from April up to selected month
                  </span>
                </button>
              </div>
            </div>

            {/* 3. Selected Month (Strict Chronological FY List) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                {filterMode === 'single' ? 'Month to Export' : 'Audited Cutoff Month'}
              </label>
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              >
                {FY_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* 4. Granularity Toggle */}
            <div className="flex flex-col gap-1.5">
              <label className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-slate-500" />
                Stock Sheet Granularity
              </label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => setIncludeSizes(false)}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col gap-0.5 ${
                    !includeSizes
                      ? 'border-emerald-600 bg-emerald-50/50 text-emerald-950 font-semibold shadow-xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-1 text-xs">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${
                        !includeSizes ? 'text-emerald-600' : 'text-slate-300'
                      }`}
                    />
                    Company Standard
                  </span>
                  <span className="text-[10px] text-slate-500 font-normal">
                    Item-Wise Aggregated (Exact Match)
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIncludeSizes(true)}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col gap-0.5 ${
                    includeSizes
                      ? 'border-emerald-600 bg-emerald-50/50 text-emerald-950 font-semibold shadow-xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-1 text-xs">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${
                        includeSizes ? 'text-emerald-600' : 'text-slate-300'
                      }`}
                    />
                    Detailed
                  </span>
                  <span className="text-[10px] text-slate-500 font-normal">
                    Item + Size Breakdown Included
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Workbook Structure Information */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Dynamic 26-Sheet Workbook Architecture
            </span>
            <ul className="text-[11px] text-slate-600 space-y-1 list-disc list-inside">
              <li>
                <strong className="text-slate-800">Sheet 1 (Month Summary):</strong> Full FY Apr–Mar recovery table with live cross-sheet formulas to SUMMARY.
              </li>
              <li>
                <strong className="text-slate-800">Sheet 2 (SUMMARY):</strong> Stacked monthly blocks linking to all 12 branch totals.
              </li>
              <li>
                <strong className="text-slate-800">12 Working Sheets:</strong> Pithampur, Ahmedabad, Indore, Ankleshwar, Bhopal, Gwalior, Jabalpur, Raipur, Jaipur, Delhi NCR, Lucknow, Pune (19 consistent columns).
              </li>
              <li>
                <strong className="text-slate-800">12 Stock Sheets:</strong> Opening, Received, Closing, Distribute, Rates, and 5 summary bottom rows.
              </li>
            </ul>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={downloading}
            className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg font-semibold text-xs transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-xs shadow-sm transition cursor-pointer disabled:opacity-70"
          >
            {downloading ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Generating Live from Database...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Download Workbook (.xlsx)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
