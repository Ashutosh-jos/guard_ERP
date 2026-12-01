import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import StateBranchSelector from '../components/common/StateBranchSelector';
import {
  FileSpreadsheet,
  Download,
  Upload,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Filter,
  Building2,
  Calendar,
  CreditCard,
  Edit2,
  X,
  Check,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import api from '../api/axios';
import { formatDate } from '../utils/date';

export default function RecoveryTracker() {
  const { user, isHOAdmin, isAccounts, isBranchManager } = useAuth();
  const canEdit = isHOAdmin || isAccounts;

  const [matrixData, setMatrixData] = useState({ months: [], month_labels: [], rows: [], summary: {} });
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Filters
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [fromMonth, setFromMonth] = useState('2026-04');
  const [toMonth, setToMonth] = useState('2026-08');
  const [searchTerm, setSearchTerm] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('ALL'); // 'ALL' | 'PENDING' | 'CLEARED'

  // Update Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [activeRow, setActiveRow] = useState(null);
  const [editRemarks, setEditRemarks] = useState('');
  const [editDeductions, setEditDeductions] = useState({}); // { [month]: { actual_deducted_amount, status } }
  const [updating, setUpdating] = useState(false);

  // Bulk Import Modal State
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importBranchId, setImportBranchId] = useState('');
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState(null);

  useEffect(() => {
    fetchBranches();
  }, []);

  useEffect(() => {
    fetchMatrix();
  }, [selectedBranchId, fromMonth, toMonth, balanceFilter]);

  const fetchBranches = async () => {
    try {
      const res = await api.get('/api/branches/');
      setBranches(res.data);
      if (res.data.length > 0 && !selectedBranchId) {
        if (isBranchManager && user?.branch_id) {
          setSelectedBranchId(user.branch_id.toString());
          setImportBranchId(user.branch_id.toString());
        } else {
          setImportBranchId(res.data[0].id.toString());
        }
      }
    } catch (err) {
      console.error('Failed to load branches', err);
    }
  };

  const fetchMatrix = async () => {
    try {
      setLoading(true);
      setError('');
      let url = `/api/recovery/matrix?from_month=${fromMonth}&to_month=${toMonth}&balance_filter=${balanceFilter}`;
      if (selectedBranchId) url += `&branch_id=${selectedBranchId}`;
      if (searchTerm.trim()) url += `&search=${encodeURIComponent(searchTerm.trim())}`;

      const res = await api.get(url);
      setMatrixData(res.data);
    } catch (err) {
      setError('Failed to load Recovery Matrix data.');
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchMatrix();
  };

  // Export Recovery Excel (.xlsx)
  const handleExportExcel = async () => {
    try {
      let url = `/api/recovery/export-excel?from_month=${fromMonth}&to_month=${toMonth}&balance_filter=${balanceFilter}`;
      if (selectedBranchId) url += `&branch_id=${selectedBranchId}`;
      if (searchTerm.trim()) url += `&search=${encodeURIComponent(searchTerm.trim())}`;

      const response = await api.get(url, { responseType: 'blob' });
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.setAttribute('download', `Uniform_Recovery_Matrix_${fromMonth}_to_${toMonth}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setSuccess('Recovery Matrix Excel downloaded successfully.');
    } catch (err) {
      setError('Failed to download Recovery Excel.');
    }
  };

  // Open Edit Modal
  const openEditModal = (row) => {
    setActiveRow(row);
    setEditRemarks(row.remarks || '');

    const initialDeds = {};
    matrixData.months.forEach((m) => {
      const cell = row.monthly_deductions[m] || {};
      initialDeds[m] = {
        actual_deducted_amount: cell.actual_deducted_amount?.toString() || '0.00',
        status: cell.status || 'DEDUCTED',
      };
    });
    setEditDeductions(initialDeds);
    setShowEditModal(true);
  };

  const handleSaveRecovery = async (e) => {
    e.preventDefault();
    if (!activeRow) return;

    try {
      setUpdating(true);
      setError('');
      const deductionsList = Object.entries(editDeductions).map(([m, data]) => ({
        month: m,
        actual_deducted_amount: parseFloat(data.actual_deducted_amount) || 0,
        status: data.status,
      }));

      await api.patch(`/api/recovery/${activeRow.issue_id}/update`, {
        remarks: editRemarks,
        deductions: deductionsList,
      });

      setSuccess(`Recovery details updated for Guard #${activeRow.ticket_no}.`);
      setShowEditModal(false);
      fetchMatrix();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update recovery record.');
    } finally {
      setUpdating(false);
    }
  };

  // Bulk Import
  const handleBulkImport = async (e) => {
    e.preventDefault();
    if (!importFile) {
      setError('Please select an Excel file (.xlsx) to import.');
      return;
    }
    if (!importBranchId) {
      setError('Please select a destination branch for this recovery sheet.');
      return;
    }

    try {
      setImporting(true);
      setError('');
      setSuccess('');
      setImportSummary(null);

      const formData = new FormData();
      formData.append('file', importFile);
      formData.append('branch_id', importBranchId);

      const res = await api.post('/api/recovery/bulk-import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setImportSummary(res.data);
      setSuccess(res.data.message);
      fetchMatrix();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to import recovery sheet.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Uniform Issue & Recovery Matrix
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              Official Company Ledger
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Tracks employee uniform rates, cash received, monthly payroll salary deductions, and live outstanding balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canEdit && (
            <button
              onClick={() => {
                setShowImportModal(true);
                setImportSummary(null);
                setImportFile(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Old Recovery Sheet
            </button>
          )}

          <button
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-sm transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Recovery Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Alert Notices */}
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2 text-xs text-emerald-700">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {success}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* State -> Branch Selector */}
            {!isBranchManager && (
              <div className="min-w-[320px]">
                <StateBranchSelector
                  branches={branches}
                  selectedBranchId={selectedBranchId}
                  onBranchChange={(bId) => setSelectedBranchId(bId)}
                  includeAll={true}
                  compact={true}
                  stateLabel=""
                  branchLabel=""
                />
              </div>
            )}

            {/* From Month */}
            <div className="flex items-center gap-1.5">
              <label className="text-xs font-semibold text-slate-600">From:</label>
              <input
                type="month"
                value={fromMonth}
                onChange={(e) => setFromMonth(e.target.value)}
                className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:ring-1 focus:ring-blue-600 outline-hidden"
              />
            </div>

            {/* To Month */}
            <div className="flex items-center gap-1.5">
              <label className="text-xs font-semibold text-slate-600">To:</label>
              <input
                type="month"
                value={toMonth}
                onChange={(e) => setToMonth(e.target.value)}
                className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:ring-1 focus:ring-blue-600 outline-hidden"
              />
            </div>

            {/* Status Filter Chips */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {['ALL', 'PENDING', 'CLEARED'].map((f) => (
                <button
                  key={f}
                  onClick={() => setBalanceFilter(f)}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-bold transition cursor-pointer ${
                    balanceFilter === f
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {f === 'ALL' ? 'All Records' : f === 'PENDING' ? 'Pending Balance' : 'Cleared (0 Balance)'}
                </button>
              ))}
            </div>
          </div>

          {/* Search Form */}
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative w-52 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search ticket / guard / unit..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:ring-1 focus:ring-blue-600 outline-hidden"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              Search
            </button>
          </form>
        </div>

        {/* Summary Metric Ribbon */}
        {matrixData.summary && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-6 text-xs text-slate-600">
            <div>
              Total Employees: <strong className="text-slate-900">{matrixData.summary.total_rows || 0}</strong>
            </div>
            <div>
              Total Rate: <strong className="font-mono text-slate-900">₹{(matrixData.summary.total_rate_sum || 0).toFixed(2)}</strong>
            </div>
            <div>
              Cash Collected: <strong className="font-mono text-blue-700">₹{(matrixData.summary.total_cash_sum || 0).toFixed(2)}</strong>
            </div>
            <div>
              Total Recovered: <strong className="font-mono text-emerald-700">₹{(matrixData.summary.total_recovered_sum || 0).toFixed(2)}</strong>
            </div>
            <div>
              Outstanding Balance: <strong className="font-mono text-amber-700">₹{(matrixData.summary.total_balance_sum || 0).toFixed(2)}</strong>
            </div>
          </div>
        )}
      </div>

      {/* MATRIX DATA TABLE */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto max-h-[70vh]">
          <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
            <thead className="bg-slate-900 text-white font-semibold sticky top-0 z-20 shadow-xs">
              <tr>
                <th className="py-2.5 px-3 border-r border-slate-800">Date</th>
                <th className="py-2.5 px-2 border-r border-slate-800 text-center">S.No</th>
                <th className="py-2.5 px-3 border-r border-slate-800">Ticket No</th>
                <th className="py-2.5 px-3 border-r border-slate-800">Name-Employee</th>
                <th className="py-2.5 px-3 border-r border-slate-800">Client / Unit Name</th>
                <th className="py-2.5 px-3 border-r border-slate-800">Item Name</th>
                <th className="py-2.5 px-3 border-r border-slate-800 text-right">Rate (₹)</th>
                <th className="py-2.5 px-2 border-r border-slate-800 text-center">Inst.</th>
                <th className="py-2.5 px-3 border-r border-slate-800 text-right bg-blue-950">Cash (₹)</th>

                {/* Dynamic Month Columns */}
                {matrixData.month_labels?.map((mLabel) => (
                  <th
                    key={mLabel}
                    className="py-2.5 px-3 border-r border-slate-800 text-right bg-sky-950 font-bold"
                  >
                    {mLabel}
                  </th>
                ))}

                <th className="py-2.5 px-3 border-r border-slate-800 text-right bg-emerald-950 font-bold">Total (₹)</th>
                <th className="py-2.5 px-3 border-r border-slate-800 text-right bg-rose-950 font-bold">Balance (₹)</th>
                <th className="py-2.5 px-4 border-r border-slate-800">Remarks</th>
                {canEdit && <th className="py-2.5 px-3 text-center">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={13 + (matrixData.months?.length || 0)} className="py-12 text-center text-slate-400">
                    Loading Recovery Matrix data...
                  </td>
                </tr>
              ) : matrixData.rows?.length === 0 ? (
                <tr>
                  <td colSpan={13 + (matrixData.months?.length || 0)} className="py-12 text-center text-slate-400">
                    No recovery records found matching active filters.
                  </td>
                </tr>
              ) : (
                matrixData.rows.map((row) => {
                  const hasPendingBalance = parseFloat(row.balance) > 0;

                  return (
                    <tr
                      key={row.issue_id}
                      className={`hover:bg-slate-50/70 transition ${
                        hasPendingBalance ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      <td className="py-2 px-3 font-mono text-slate-500 border-r border-slate-100">
                        {row.date}
                      </td>
                      <td className="py-2 px-2 text-center text-slate-400 font-mono border-r border-slate-100">
                        {row.s_no}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-blue-900 border-r border-slate-100">
                        {row.ticket_no}
                        {row.is_legacy_import && (
                          <span className="ml-1 px-1 py-0.2 bg-slate-100 text-slate-600 rounded text-[9px]">
                            Old
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-bold text-slate-900 border-r border-slate-100">
                        {row.employee_name}
                      </td>
                      <td className="py-2 px-3 text-slate-700 border-r border-slate-100">
                        {row.client_unit_name}
                      </td>
                      <td className="py-2 px-3 text-slate-600 max-w-xs truncate border-r border-slate-100">
                        {row.item_name}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 border-r border-slate-100">
                        ₹{parseFloat(row.rate).toFixed(2)}
                      </td>
                      <td className="py-2 px-2 text-center font-mono border-r border-slate-100 text-slate-600">
                        {row.installments || '-'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-blue-800 bg-blue-50/30 border-r border-slate-100">
                        {parseFloat(row.cash) > 0 ? `₹${parseFloat(row.cash).toFixed(2)}` : '-'}
                      </td>

                      {/* Dynamic Month Cells */}
                      {matrixData.months?.map((m) => {
                        const cell = row.monthly_deductions[m];
                        const actualVal = cell?.actual_deducted_amount || 0;

                        return (
                          <td
                            key={m}
                            className={`py-2 px-3 text-right font-mono border-r border-slate-100 ${
                              actualVal > 0 ? 'bg-sky-50/40 text-sky-900 font-bold' : 'text-slate-300'
                            }`}
                          >
                            {actualVal > 0 ? `₹${actualVal.toFixed(2)}` : '-'}
                          </td>
                        );
                      })}

                      {/* Total Recovered */}
                      <td className="py-2 px-3 text-right font-mono font-bold text-emerald-800 bg-emerald-50/40 border-r border-slate-100">
                        ₹{parseFloat(row.total_recovered).toFixed(2)}
                      </td>

                      {/* Balance */}
                      <td className="py-2 px-3 text-right font-mono font-bold border-r border-slate-100">
                        {hasPendingBalance ? (
                          <span className="px-2 py-0.5 rounded font-bold text-red-700 bg-red-50 border border-red-200">
                            ₹{parseFloat(row.balance).toFixed(2)}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded font-bold text-emerald-700 bg-emerald-50 border border-emerald-200">
                            ₹0.00 (Cleared)
                          </span>
                        )}
                      </td>

                      <td className="py-2 px-4 text-slate-500 italic max-w-xs truncate border-r border-slate-100">
                        {row.remarks || '-'}
                      </td>

                      {canEdit && (
                        <td className="py-2 px-3 text-center">
                          <button
                            onClick={() => openEditModal(row)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded text-xs font-semibold transition cursor-pointer"
                            title="Update monthly recovery & remarks"
                          >
                            <Edit2 className="w-3 h-3" />
                            Update
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* UPDATE RECOVERY MODAL */}
      {showEditModal && activeRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Update Monthly Salary Recovery
                </h2>
                <p className="text-xs text-slate-500 font-mono">
                  Guard #{activeRow.ticket_no} — {activeRow.employee_name} ({activeRow.client_unit_name})
                </p>
              </div>
              <button
                onClick={() => setShowEditModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRecovery} className="space-y-4 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-slate-500 block">Total Uniform Rate:</span>
                  <strong className="font-mono text-slate-900 text-sm">₹{parseFloat(activeRow.rate).toFixed(2)}</strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Cash Paid:</span>
                  <strong className="font-mono text-blue-800 text-sm">₹{parseFloat(activeRow.cash).toFixed(2)}</strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Current Balance:</span>
                  <strong className="font-mono text-red-700 text-sm">₹{parseFloat(activeRow.balance).toFixed(2)}</strong>
                </div>
              </div>

              {/* Monthly Recovery Fields */}
              <div className="space-y-2">
                <label className="block font-bold text-slate-800">
                  Monthly Deducted Amounts (₹)
                </label>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {matrixData.months.map((m) => {
                    const label = matrixData.month_labels[matrixData.months.indexOf(m)] || m;
                    const val = editDeductions[m]?.actual_deducted_amount || '';
                    const st = editDeductions[m]?.status || 'DEDUCTED';

                    return (
                      <div
                        key={m}
                        className="flex items-center gap-3 p-2 bg-white border border-slate-200 rounded-lg"
                      >
                        <span className="w-20 font-bold text-slate-700 font-mono">{label}</span>
                        <div className="relative flex-1">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono">
                            ₹
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={val}
                            onChange={(e) =>
                              setEditDeductions({
                                ...editDeductions,
                                [m]: { ...editDeductions[m], actual_deducted_amount: e.target.value },
                              })
                            }
                            className="w-full pl-6 pr-2 py-1 border border-slate-300 rounded font-mono font-bold text-slate-900 outline-hidden focus:ring-1 focus:ring-blue-600 text-xs"
                          />
                        </div>

                        <select
                          value={st}
                          onChange={(e) =>
                            setEditDeductions({
                              ...editDeductions,
                              [m]: { ...editDeductions[m], status: e.target.value },
                            })
                          }
                          className="px-2 py-1 border border-slate-300 rounded bg-white text-slate-700 text-[11px] font-semibold"
                        >
                          <option value="DEDUCTED">Deducted</option>
                          <option value="PENDING">Pending</option>
                          <option value="FNF_RECOVERY">FnF Recovery</option>
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Remarks */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Remarks / Status Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Cleared via payroll / Left job in May / Resigned..."
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {updating ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK IMPORT MODAL */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  Import Official Recovery Sheet (.xlsx)
                </h2>
              </div>
              <button
                onClick={() => setShowImportModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBulkImport} className="space-y-4 text-xs">
              <p className="text-slate-500 text-xs">
                Upload your legacy <em>Uniform Issue and recovery status</em> format Excel sheet. It creates historical guard records and salary deduction tracking without altering current physical inventory.
              </p>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Destination Branch *
                </label>
                <select
                  required
                  value={importBranchId}
                  onChange={(e) => setImportBranchId(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs bg-white text-slate-900 font-semibold"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name} ({b.city})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Choose Excel (.xlsx) File *
                </label>
                <input
                  type="file"
                  required
                  accept=".xlsx, .xls"
                  onChange={(e) => setImportFile(e.target.files[0])}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              {importSummary && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg space-y-1">
                  <div className="flex items-center gap-1.5 text-emerald-800 font-bold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Import Completed Successfully!</span>
                  </div>
                  <p className="text-[11px] text-emerald-700">
                    Imported <strong>{importSummary.imported_count}</strong> records. Skipped: {importSummary.skipped_count}.
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={importing}
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {importing ? 'Importing...' : 'Upload & Process Sheet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
