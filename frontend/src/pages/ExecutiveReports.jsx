import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  FileSpreadsheet,
  Download,
  Filter,
  RefreshCw,
  Building2,
  Calendar,
  Layers,
  TrendingUp,
  AlertTriangle,
  UserCheck,
  ShieldCheck,
  Boxes,
  IndianRupee,
  Search,
  Sparkles,
} from 'lucide-react';
import api from '../api/axios';
import MasterExcelExportModal from '../components/common/MasterExcelExportModal';
import StateBranchSelector from '../components/common/StateBranchSelector';

const FY_MONTH_OPTIONS = [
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

export default function ExecutiveReports() {
  const { user, isHOAdmin, isBranchManager } = useAuth();

  const [activeTab, setActiveTab] = useState('STOCK_REPORT'); // 'STOCK_REPORT' | 'EXECUTIVE_SUMMARY'
  const [branches, setBranches] = useState([]);
  const [loadingBranches, setLoadingBranches] = useState(true);

  // Tab 1: Stock Report States (Persisted in localStorage across page refreshes)
  const [selectedBranch, setSelectedBranch] = useState(() => {
    if (isBranchManager && user?.branch_id) return String(user.branch_id);
    return localStorage.getItem('balaji_erp_report_branch') || '1';
  });
  const [selectedMonth, setSelectedMonth] = useState(() => {
    return localStorage.getItem('balaji_erp_report_month') || '2026-07';
  });
  const [stockData, setStockData] = useState(null);
  const [loadingStock, setLoadingStock] = useState(false);
  const [stockSearch, setStockSearch] = useState('');
  const [exportingStock, setExportingStock] = useState(false);

  const handleBranchChange = (bId) => {
    setSelectedBranch(bId);
    localStorage.setItem('balaji_erp_report_branch', bId);
  };

  const handleMonthChange = (m) => {
    setSelectedMonth(m);
    localStorage.setItem('balaji_erp_report_month', m);
  };

  // Tab 2: Executive Summary States
  const [summaryMonth, setSummaryMonth] = useState('');
  const [summaryData, setSummaryData] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summarySearch, setSummarySearch] = useState('');
  const [exportingSummary, setExportingSummary] = useState(false);

  // Master 26-Sheet Workbook Modal
  const [showMasterModal, setShowMasterModal] = useState(false);

  const [error, setError] = useState('');

  useEffect(() => {
    fetchBranches();
  }, []);

  useEffect(() => {
    if (activeTab === 'STOCK_REPORT' && selectedBranch) {
      fetchStockReport();
    } else if (activeTab === 'EXECUTIVE_SUMMARY') {
      fetchExecutiveSummary();
    }
  }, [activeTab, selectedBranch, selectedMonth, summaryMonth]);

  const fetchBranches = async () => {
    try {
      setLoadingBranches(true);
      const res = await api.get('/api/branches/');
      setBranches(res.data);
      if (!isBranchManager && res.data.length > 0) {
        const saved = localStorage.getItem('balaji_erp_report_branch');
        const exists = saved && res.data.some((b) => String(b.id) === String(saved));
        if (exists) {
          setSelectedBranch(saved);
        } else if (!selectedBranch) {
          const defaultId = String(res.data[0].id);
          setSelectedBranch(defaultId);
          localStorage.setItem('balaji_erp_report_branch', defaultId);
        }
      }
    } catch (err) {
      console.error('Failed to load branches', err);
    } finally {
      setLoadingBranches(false);
    }
  };

  const fetchStockReport = async () => {
    try {
      setLoadingStock(true);
      setError('');
      const res = await api.get(`/api/reports/stock-monthly?branch_id=${selectedBranch}&month=${selectedMonth}`);
      setStockData(res.data);
    } catch (err) {
      setError('Failed to fetch monthly stock report.');
      console.error(err);
    } finally {
      setLoadingStock(false);
    }
  };

  const fetchExecutiveSummary = async () => {
    try {
      setLoadingSummary(true);
      setError('');
      const q = summaryMonth ? `?month=${summaryMonth}` : '';
      const res = await api.get(`/api/reports/executive-summary${q}`);
      setSummaryData(res.data);
    } catch (err) {
      setError('Failed to fetch executive summary.');
      console.error(err);
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleExportStockExcel = async () => {
    try {
      setExportingStock(true);
      const res = await api.get(
        `/api/reports/stock-monthly/export-excel?branch_id=${selectedBranch}&month=${selectedMonth}`,
        { responseType: 'blob' }
      );
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Uniform_Stock_Report_${selectedMonth}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      alert('Failed to export Excel file.');
    } finally {
      setExportingStock(false);
    }
  };

  const handleExportSummaryExcel = async () => {
    try {
      setExportingSummary(true);
      const q = summaryMonth ? `?month=${summaryMonth}` : '';
      const res = await api.get(`/api/reports/executive-summary/export-excel${q}`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const mLabel = summaryMonth || 'All_Time';
      a.download = `Balaji_HO_Executive_Summary_${mLabel}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      alert('Failed to export Excel file.');
    } finally {
      setExportingSummary(false);
    }
  };

  const filteredStockRows = stockData?.rows?.filter((r) =>
    r.item_name.toLowerCase().includes(stockSearch.toLowerCase()) ||
    r.size.toLowerCase().includes(stockSearch.toLowerCase())
  ) || [];

  const filteredSummaryRows = summaryData?.rows?.filter((r) =>
    r.branch_name.toLowerCase().includes(summarySearch.toLowerCase()) ||
    r.incharge.toLowerCase().includes(summarySearch.toLowerCase()) ||
    r.state.toLowerCase().includes(summarySearch.toLowerCase())
  ) || [];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-blue-50 text-blue-600 rounded-lg">
              <FileSpreadsheet className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Stock & Executive Reports
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real company audited opening & closing inventory, size-wise distributions, and HO executive recovery statements.
          </p>
        </div>

        {/* Tab Switcher & Master Excel Button */}
        <div className="flex flex-wrap items-center gap-2.5">
          {(!isBranchManager || isHOAdmin) && (
            <button
              onClick={() => setShowMasterModal(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white rounded-lg text-xs font-bold shadow-xs hover:shadow transition cursor-pointer"
              title="Download Complete 26-Sheet Company Review Excel with Live Formulas"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-200" />
              <span>Download 26-Sheet Review Excel</span>
            </button>
          )}

          <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
            <button
              onClick={() => setActiveTab('STOCK_REPORT')}
              className={`px-4 py-2 rounded-md transition cursor-pointer flex items-center gap-2 ${
                activeTab === 'STOCK_REPORT'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Boxes className="w-3.5 h-3.5" />
              Monthly Stock Report
            </button>
            <button
              onClick={() => setActiveTab('EXECUTIVE_SUMMARY')}
              className={`px-4 py-2 rounded-md transition cursor-pointer flex items-center gap-2 ${
                activeTab === 'EXECUTIVE_SUMMARY'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              HO Executive Summary
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 1: MONTHLY OPENING & CLOSING STOCK REPORT */}
      {activeTab === 'STOCK_REPORT' && (
        <div className="space-y-6">
          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {/* State -> Branch Selector */}
              {!isBranchManager && (
                <div className="min-w-[320px]">
                  <StateBranchSelector
                    branches={branches}
                    selectedBranchId={selectedBranch}
                    onBranchChange={(bId) => handleBranchChange(bId)}
                    compact={true}
                    stateLabel=""
                    branchLabel=""
                  />
                </div>
              )}

              {/* Month Selector */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Month:
                </span>
                <select
                  value={selectedMonth}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="bg-slate-50 border border-slate-300 text-xs font-semibold rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  {FY_MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter items or sizes..."
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 w-48 sm:w-64"
                />
              </div>
            </div>

            {/* Actions: Refresh & Excel Export */}
            <div className="flex items-center gap-2">
              <button
                onClick={fetchStockReport}
                disabled={loadingStock}
                className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                title="Refresh Report"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingStock ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={handleExportStockExcel}
                disabled={exportingStock}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportingStock ? 'Exporting...' : 'Export to Excel'}</span>
              </button>
            </div>
          </div>

          {/* Stock KPI Summary Cards */}
          {stockData && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-slate-500">Catalogued Items</span>
                <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                  {stockData.summary.total_items}
                </p>
                <span className="text-[10px] text-slate-400">Total variants</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-blue-600">Opening Stock</span>
                <p className="text-xl font-bold font-mono text-blue-700 mt-1">
                  {stockData.summary.total_opening}
                </p>
                <span className="text-[10px] text-slate-400">Physical units</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-amber-600">Received (HO)</span>
                <p className="text-xl font-bold font-mono text-amber-700 mt-1">
                  {stockData.summary.total_received}
                </p>
                <span className="text-[10px] text-slate-400">From challans</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-purple-600">Distributed</span>
                <p className="text-xl font-bold font-mono text-purple-700 mt-1">
                  {stockData.summary.total_distributed}
                </p>
                <span className="text-[10px] text-slate-400">Issued to guards</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-emerald-600">Closing Stock</span>
                <p className="text-xl font-bold font-mono text-emerald-700 mt-1">
                  {stockData.summary.total_closing}
                </p>
                <span className="text-[10px] text-slate-400">Available fresh</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-slate-700">Stock Value</span>
                <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                  ₹{stockData.summary.total_closing_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </p>
                <span className="text-[10px] text-slate-400">At base/custom rates</span>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Item Name</th>
                    <th className="py-3 px-4">Size Variant</th>
                    <th className="py-3 px-4 text-right">Rate (₹)</th>
                    <th className="py-3 px-4 text-center">Opening</th>
                    <th className="py-3 px-4 text-center">Received</th>
                    <th className="py-3 px-4 text-center">Distributed</th>
                    <th className="py-3 px-4 text-center">Closing</th>
                    <th className="py-3 px-4 text-right">Closing Value (₹)</th>
                    <th className="py-3 px-4 text-center">Used Returns</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {loadingStock ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400 font-sans">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                        Loading stock report data...
                      </td>
                    </tr>
                  ) : filteredStockRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 font-sans">
                        No stock records found for this branch and filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStockRows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/60 transition">
                        <td className="py-2.5 px-4 font-sans font-medium text-slate-900">
                          {r.item_name}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                              r.size === 'Unassigned'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : r.size === 'Free'
                                ? 'bg-slate-100 text-slate-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {r.size}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-700 font-semibold">
                          ₹{r.rate.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-4 text-center text-blue-900">{r.opening}</td>
                        <td className="py-2.5 px-4 text-center text-slate-500">{r.received}</td>
                        <td className="py-2.5 px-4 text-center text-slate-500">{r.distributed}</td>
                        <td className="py-2.5 px-4 text-center font-bold text-emerald-700">
                          {r.closing}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                          ₹{r.closing_value.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-4 text-center text-slate-600">
                          {r.returned_used_qty > 0 ? (
                            <span className="text-amber-700 font-bold">{r.returned_used_qty}</span>
                          ) : (
                            '0'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HO EXECUTIVE SUMMARY (BRANCH-WISE KPIS) */}
      {activeTab === 'EXECUTIVE_SUMMARY' && (
        <div className="space-y-6">
          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {/* Period Filter for Executive Summary */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Period:
                </span>
                <select
                  value={summaryMonth}
                  onChange={(e) => setSummaryMonth(e.target.value)}
                  className="bg-slate-50 border border-slate-300 text-xs font-semibold rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="">All Time (FY 26-27)</option>
                  {FY_MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter branch or incharge..."
                  value={summarySearch}
                  onChange={(e) => setSummarySearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 w-48 sm:w-64"
                />
              </div>
            </div>

            {/* Actions: Refresh & Excel Export */}
            <div className="flex items-center gap-2">
              <button
                onClick={fetchExecutiveSummary}
                disabled={loadingSummary}
                className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                title="Refresh Summary"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={handleExportSummaryExcel}
                disabled={exportingSummary}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportingSummary ? 'Exporting...' : 'Export to Excel'}</span>
              </button>
            </div>
          </div>

          {/* KPI Summary Cards */}
          {summaryData && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-slate-500">Total Branches</span>
                <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                  {summaryData.summary.total_branches}
                </p>
                <span className="text-[10px] text-slate-400">Across 6 States</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-blue-600">Guard Joining</span>
                <p className="text-xl font-bold font-mono text-blue-700 mt-1">
                  {summaryData.summary.total_joining}
                </p>
                <span className="text-[10px] text-slate-400">Audited issues</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-emerald-600">Total Sales</span>
                <p className="text-xl font-bold font-mono text-emerald-700 mt-1">
                  ₹{summaryData.summary.total_sales.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </p>
                <span className="text-[10px] text-slate-400">Packages & uniform</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-purple-600">FOC Uniforms</span>
                <p className="text-xl font-bold font-mono text-purple-700 mt-1">
                  {summaryData.summary.total_foc}
                </p>
                <span className="text-[10px] text-slate-400">Zero charges</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-rose-600">Left / Loss</span>
                <p className="text-xl font-bold font-mono text-rose-700 mt-1">
                  {summaryData.summary.total_left_loss}
                </p>
                <span className="text-[10px] text-slate-400">Guards left</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-emerald-700">Total Recovered</span>
                <p className="text-xl font-bold font-mono text-emerald-800 mt-1">
                  ₹{summaryData.summary.total_recovered.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </p>
                <span className="text-[10px] text-slate-400">Deductions + cash</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                <span className="text-[10px] font-bold uppercase text-amber-700">Pending Balance</span>
                <p className="text-xl font-bold font-mono text-amber-800 mt-1">
                  ₹{summaryData.summary.total_pending_balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </p>
                <span className="text-[10px] text-slate-400">Remaining to collect</span>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Branch Name</th>
                    <th className="py-3 px-4">State</th>
                    <th className="py-3 px-4">Incharge / Coordinator</th>
                    <th className="py-3 px-4 text-center">New Joining</th>
                    <th className="py-3 px-4 text-right">Total Sales (₹)</th>
                    <th className="py-3 px-4 text-center">FOC</th>
                    <th className="py-3 px-4 text-center">Left / Loss</th>
                    <th className="py-3 px-4 text-right">Recovered (₹)</th>
                    <th className="py-3 px-4 text-right">Pending Balance (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {loadingSummary ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400 font-sans">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                        Loading HO executive summary...
                      </td>
                    </tr>
                  ) : filteredSummaryRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-400 font-sans">
                        No branch summary records found.
                      </td>
                    </tr>
                  ) : (
                    filteredSummaryRows.map((r) => (
                      <tr key={r.branch_id} className="hover:bg-slate-50/60 transition">
                        <td className="py-2.5 px-4 font-bold text-blue-900">{r.branch_code}</td>
                        <td className="py-2.5 px-4 font-sans font-semibold text-slate-900">
                          {r.branch_name}
                        </td>
                        <td className="py-2.5 px-4 font-sans text-slate-600">{r.state}</td>
                        <td className="py-2.5 px-4 font-sans text-slate-800">
                          <div>{r.incharge}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{r.phone}</div>
                        </td>
                        <td className="py-2.5 px-4 text-center font-bold text-blue-900">
                          {r.joining_count}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                          ₹{r.total_sales.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-4 text-center text-purple-700">{r.foc_count}</td>
                        <td className="py-2.5 px-4 text-center text-rose-700 font-bold">
                          {r.left_loss_count}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-emerald-700">
                          ₹{r.recovered_amount.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-amber-700">
                          ₹{r.pending_balance.toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Master 26-Sheet Excel Generator Modal */}
      <MasterExcelExportModal
        isOpen={showMasterModal}
        onClose={() => setShowMasterModal(false)}
      />
    </div>
  );
}
