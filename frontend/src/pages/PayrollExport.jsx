import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  FileSpreadsheet,
  Download,
  Filter,
  CheckCircle,
  AlertTriangle,
  RefreshCw,
  Search,
} from 'lucide-react';
import api from '../api/axios';
import StatusBadge from '../components/common/StatusBadge';

export default function PayrollExport() {
  const { user, isAccounts, isBranchManager } = useAuth();
  const [deductions, setDeductions] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Filters
  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedBranch, setSelectedBranch] = useState(
    isBranchManager && user?.branch_id ? String(user.branch_id) : ''
  );
  const [selectedStatus, setSelectedStatus] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (isBranchManager && user?.branch_id) {
      setSelectedBranch(String(user.branch_id));
    }
  }, [isBranchManager, user]);

  useEffect(() => {
    fetchDeductions();
    if (!isBranchManager) {
      loadBranches();
    }
  }, [selectedMonth, selectedBranch, selectedStatus]);

  const fetchDeductions = async () => {
    try {
      setLoading(true);
      let url = '/api/payroll/deductions?';
      if (selectedMonth) url += `month=${selectedMonth}&`;
      if (selectedBranch) url += `branch_id=${selectedBranch}&`;
      if (selectedStatus) url += `status_filter=${selectedStatus}&`;

      const res = await api.get(url);
      setDeductions(res.data);
    } catch (err) {
      setError('Failed to fetch salary deductions.');
    } finally {
      setLoading(false);
    }
  };

  const loadBranches = async () => {
    try {
      const res = await api.get('/api/ledger/branches');
      setBranches(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateStatus = async (deductionId, newStatus) => {
    try {
      setError('');
      setSuccess('');
      await api.patch(`/api/payroll/deductions/${deductionId}/status`, {
        status: newStatus,
      });
      setSuccess(`Updated deduction #${deductionId} status to ${newStatus}.`);
      fetchDeductions();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update deduction status.');
    }
  };

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      let url = '/api/payroll/export-excel?';
      if (selectedMonth) url += `month=${selectedMonth}&`;
      if (selectedBranch) url += `branch_id=${selectedBranch}&`;
      if (selectedStatus) url += `status_filter=${selectedStatus}&`;

      const response = await api.get(url, {
        responseType: 'blob',
      });

      // Trigger browser file download
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.setAttribute(
        'download',
        `Uniform_Salary_Deductions_${selectedMonth || 'all'}.xlsx`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      setSuccess('Monthly Salary Deduction Excel exported successfully!');
    } catch (err) {
      setError('Failed to export Excel.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-purple-600" />
            Monthly Salary Deduction & Payroll Ledger
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Track 2-month 50%-50% uniform salary deductions, flag absconding guards for FnF recovery, and download 1-click Excel sheets.
          </p>
        </div>

        <button
          onClick={handleExportExcel}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-60"
        >
          <Download className="w-4 h-4" />
          {exporting ? 'Generating Excel...' : '1-Click Export Excel (.xlsx)'}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700 font-medium">
          {success}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs grid grid-cols-1 sm:grid-cols-4 gap-3 items-center text-xs">
        <div>
          <label className="block font-semibold text-slate-600 mb-1">
            Deduction Month (YYYY-MM)
          </label>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-600 mb-1">
            Filter by Branch
          </label>
          {isBranchManager ? (
            <div className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-blue-700">
              {user?.branch_name || `My Branch #${user?.branch_id || ''}`}
            </div>
          ) : (
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="w-full p-2 border border-slate-300 rounded-lg text-xs"
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.branch_id} value={b.branch_id}>
                  {b.branch_name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <label className="block font-semibold text-slate-600 mb-1">
            Deduction Status
          </label>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="w-full p-2 border border-slate-300 rounded-lg text-xs"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="DEDUCTED">DEDUCTED</option>
            <option value="FNF_RECOVERY">FNF_RECOVERY</option>
          </select>
        </div>

        <div className="flex items-end">
          <button
            onClick={() => {
              setSelectedMonth('');
              setSelectedBranch('');
              setSelectedStatus('');
            }}
            className="w-full p-2 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg font-medium transition cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      </div>

      {/* Deductions Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider">
                <th className="py-3 px-4">Guard Ticket No</th>
                <th className="py-3 px-4">Guard Name</th>
                <th className="py-3 px-4">Branch</th>
                <th className="py-3 px-4 text-center">Installment</th>
                <th className="py-3 px-4">Month</th>
                <th className="py-3 px-4 text-right">Amount (INR)</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Loading Salary Deductions...
                  </td>
                </tr>
              ) : deductions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No salary deduction records found.
                  </td>
                </tr>
              ) : (
                deductions.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3 px-4 font-mono font-bold text-blue-900">
                      {d.guard_ticket_no}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {d.guard_name}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-700">
                      {d.branch?.name || `Branch #${d.branch_id}`}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold">
                      <span className="px-2 py-0.5 bg-slate-100 rounded border border-slate-200">
                        {d.installment_number} / 2
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-800 font-semibold">
                      {d.deduction_month}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      ₹{parseFloat(d.amount).toFixed(2)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5">
                      {d.status === 'PENDING' && (
                        <>
                          <button
                            onClick={() => handleUpdateStatus(d.id, 'DEDUCTED')}
                            className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded font-semibold transition cursor-pointer"
                            title="Mark as deducted from salary"
                          >
                            Mark Deducted
                          </button>
                          <button
                            onClick={() => handleUpdateStatus(d.id, 'FNF_RECOVERY')}
                            className="px-2 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded font-semibold transition cursor-pointer"
                            title="Flag absconding guard for FnF settlement"
                          >
                            FnF Recovery
                          </button>
                        </>
                      )}
                      {d.status !== 'PENDING' && (
                        <button
                          onClick={() => handleUpdateStatus(d.id, 'PENDING')}
                          className="px-2 py-1 text-slate-400 hover:text-slate-600 rounded text-[11px]"
                        >
                          Revert
                        </button>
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
  );
}
