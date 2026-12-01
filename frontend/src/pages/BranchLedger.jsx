import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import StateBranchSelector from '../components/common/StateBranchSelector';
import {
  Wallet,
  Building,
  CheckCircle,
  History,
  ArrowDownRight,
  ShieldCheck,
  Search,
  AlertCircle,
  Phone,
  Edit2,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import api from '../api/axios';
import { formatDateTime, formatDate } from '../utils/date';

export default function BranchLedger() {
  const { isHOAdmin, isBranchManager } = useAuth();
  const [branches, setBranches] = useState([]);
  const [allBranchesMeta, setAllBranchesMeta] = useState([]);
  const [filterState, setFilterState] = useState('ALL');
  const [filterBranchId, setFilterBranchId] = useState('');
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Passbook Statement Modal State
  const [statementModalBranch, setStatementModalBranch] = useState(null);
  const [statementData, setStatementData] = useState(null);
  const [loadingStatement, setLoadingStatement] = useState(false);

  // Settlement Voucher Printable Modal State
  const [voucherSettlement, setVoucherSettlement] = useState(null);

  // Settlement modal state (HO_ADMIN ONLY)
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState(null);
  const [amountSettled, setAmountSettled] = useState('');
  const [paymentRefNo, setPaymentRefNo] = useState('');
  const [paymentMode, setPaymentMode] = useState('BANK_TRANSFER');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Phone edit modal state
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [phoneBranch, setPhoneBranch] = useState(null);
  const [managerPhone, setManagerPhone] = useState('');
  const [managerName, setManagerName] = useState('');
  const [phoneSubmitting, setPhoneSubmitting] = useState(false);

  useEffect(() => {
    loadLedgerData();
  }, []);

  const loadLedgerData = async () => {
    try {
      setLoading(true);
      const [bRes, sRes, metaRes] = await Promise.all([
        api.get('/api/ledger/branches'),
        api.get('/api/ledger/settlements'),
        api.get('/api/branches/'),
      ]);
      setBranches(bRes.data);
      setSettlements(sRes.data);
      setAllBranchesMeta(metaRes.data || []);
    } catch (err) {
      setError('Failed to load ledger data.');
    } finally {
      setLoading(false);
    }
  };

  const openSettleModal = (branch) => {
    setSelectedBranch(branch);
    setAmountSettled(branch.pending_cash_balance);
    setPaymentRefNo('');
    setPaymentMode('BANK_TRANSFER');
    setRemarks('');
    setShowSettleModal(true);
  };

  const openStatementModal = async (branch) => {
    setStatementModalBranch(branch);
    setStatementData(null);
    setLoadingStatement(true);
    try {
      const res = await api.get(`/api/ledger/branches/${branch.branch_id}/statement`);
      setStatementData(res.data);
    } catch (err) {
      console.error('Failed to load passbook statement', err);
    } finally {
      setLoadingStatement(false);
    }
  };

  const openPhoneModal = (b) => {
    setPhoneBranch(b);
    setManagerPhone(b.phone || '');
    setManagerName(b.manager_name || '');
    setShowPhoneModal(true);
  };

  const handlePhoneSubmit = async (e) => {
    e.preventDefault();
    if (!phoneBranch) return;
    setError('');
    setSuccess('');
    setPhoneSubmitting(true);

    try {
      await api.patch(`/api/ledger/branches/${phoneBranch.branch_id}`, {
        phone: managerPhone.trim(),
        manager_name: managerName.trim() || undefined,
      });
      setSuccess(`Updated contact for ${phoneBranch.branch_name} to ${managerPhone}.`);
      setShowPhoneModal(false);
      loadLedgerData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update branch contact.');
    } finally {
      setPhoneSubmitting(false);
    }
  };

  const handleSettleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedBranch) return;
    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      const payload = {
        branch_id: selectedBranch.branch_id,
        amount_settled: parseFloat(amountSettled),
        payment_ref_no: paymentRefNo.trim(),
        payment_mode: paymentMode,
        remarks: remarks.trim() || undefined,
      };

      await api.post('/api/ledger/settle', payload);
      setSuccess(`Settlement of ₹${amountSettled} recorded for ${selectedBranch.branch_name}.`);
      setShowSettleModal(false);
      loadLedgerData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Settlement failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Wallet className="w-6 h-6 text-emerald-600" />
            Branch Financial Ledger & Cash Balances
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isHOAdmin
              ? 'Multi-branch cash recovery ledger. Head Office super admins hold exclusive authority to settle/zero-out branch pending balances.'
              : 'Branch View: Read-only access to live pending cash balance collected from guards and historical settlements.'}
          </p>
        </div>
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

      {/* Main Branch Balances Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Branch Cash & Recovery Status
          </h2>
          {!isBranchManager && allBranchesMeta.length > 0 && (
            <div className="min-w-[300px]">
              <StateBranchSelector
                branches={allBranchesMeta}
                selectedState={filterState}
                onStateChange={setFilterState}
                selectedBranchId={filterBranchId}
                onBranchChange={setFilterBranchId}
                includeAll={true}
                compact={true}
                stateLabel=""
                branchLabel=""
              />
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider">
                <th className="py-3 px-4">Branch Name</th>
                <th className="py-3 px-4">City</th>
                <th className="py-3 px-4 text-right">Total Uniform Issued</th>
                <th className="py-3 px-4 text-right">Cash Collected</th>
                <th className="py-3 px-4 text-right">Salary Deductions</th>
                <th className="py-3 px-4 text-right">FOC Value</th>
                <th className="py-3 px-4 text-right">Total Settled</th>
                <th className="py-3 px-4 text-right">Pending Cash to HO</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Loading Branch Ledgers...
                  </td>
                </tr>
              ) : branches.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    No branches found.
                  </td>
                </tr>
              ) : (
                branches
                  .filter((b) => {
                    if (filterBranchId) return String(b.branch_id) === String(filterBranchId);
                    if (filterState && filterState !== 'ALL') {
                      const meta = allBranchesMeta.find((m) => String(m.id) === String(b.branch_id));
                      return (meta?.state || '').trim() === filterState;
                    }
                    return true;
                  })
                  .map((b) => {
                  const pending = parseFloat(b.pending_cash_balance || 0);
                  return (
                    <tr key={b.branch_id} className="hover:bg-slate-50/60 transition">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        <div className="flex items-center justify-between">
                          <span>{b.branch_name}</span>
                          <button
                            onClick={() => openPhoneModal(b)}
                            title="Edit Manager WhatsApp Phone"
                            className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="block text-[10px] text-slate-400 font-mono font-normal">
                          {b.branch_code} | Mgr: {b.manager_name} | 📱 {b.phone || 'No phone set'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{b.city}</td>
                      <td className="py-3 px-4 text-right font-mono font-medium text-slate-900">
                        ₹{parseFloat(b.total_issued_value || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700">
                        ₹{parseFloat(b.cash_issued_value || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-cyan-700">
                        ₹{parseFloat(b.salary_deduction_value || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-purple-700">
                        ₹{parseFloat(b.foc_value || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-700">
                        ₹{parseFloat(b.total_settled_amount || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold">
                        <span
                          className={`px-2 py-1 rounded text-xs ${
                            pending > 0
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          ₹{pending.toFixed(2)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openStatementModal(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 rounded text-xs font-semibold transition border border-slate-200 cursor-pointer"
                          title="View Ledger Statement / Passbook"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Statement
                        </button>
                        {isHOAdmin && (
                          <button
                            onClick={() => openSettleModal(b)}
                            disabled={pending <= 0}
                            className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold shadow-xs transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            Settle
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Historical Settlements Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" />
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Settlement & Payment History
            </h2>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider">
                <th className="py-3 px-4">Settlement ID</th>
                <th className="py-3 px-4">Branch</th>
                <th className="py-3 px-4 text-right">Amount Settled</th>
                <th className="py-3 px-4 text-right">Remaining Balance</th>
                <th className="py-3 px-4">Reference No</th>
                <th className="py-3 px-4">Payment Mode</th>
                <th className="py-3 px-4">Settled At</th>
                <th className="py-3 px-4">Remarks</th>
                <th className="py-3 px-4 text-right">Voucher</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {settlements.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400">
                    No historical settlements recorded yet.
                  </td>
                </tr>
              ) : (
                settlements.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-mono font-bold text-slate-600">
                      SET-{s.id}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {s.branch?.name || `Branch #${s.branch_id}`}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                      ₹{parseFloat(s.amount_settled).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600">
                      ₹{parseFloat(s.remaining_balance).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-800">
                      {s.payment_ref_no}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <span className="px-2 py-0.5 bg-slate-100 rounded border border-slate-200 font-medium">
                        {s.payment_mode}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500 font-mono">
                      {formatDateTime(s.settled_at)}
                    </td>
                    <td className="py-3 px-4 text-slate-500 italic">
                      {s.remarks || '-'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setVoucherSettlement(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-600 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded font-medium transition cursor-pointer border border-slate-200"
                        title="Print Settlement Voucher"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Voucher
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Phone / Contact Modal */}
      {showPhoneModal && phoneBranch && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center gap-2 mb-1">
              <Phone className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">
                Update Branch Contact
              </h2>
            </div>
            <p className="text-xs text-slate-500 mb-4 font-mono">
              Branch: {phoneBranch.branch_name} ({phoneBranch.branch_code})
            </p>

            <form onSubmit={handlePhoneSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Manager Name
                </label>
                <input
                  type="text"
                  required
                  value={managerName}
                  onChange={(e) => setManagerName(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Manager WhatsApp Phone (10 digits) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 9826012345"
                  value={managerPhone}
                  onChange={(e) => setManagerPhone(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Enter your own WhatsApp number here to test 1-click overdue reminders.
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={phoneSubmitting}
                  onClick={() => setShowPhoneModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={phoneSubmitting}
                  className="px-4 py-1.5 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 cursor-pointer shadow-xs disabled:opacity-60"
                >
                  {phoneSubmitting ? 'Saving...' : 'Save WhatsApp Number'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Settle / Zero Balance Modal (EXCLUSIVE TO HO ADMIN) */}
      {showSettleModal && selectedBranch && isHOAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center gap-2 mb-1">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                Receive Cash & Zero Balance
              </h2>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Branch: <strong>{selectedBranch.branch_name}</strong> | Current Pending:{' '}
              <span className="font-mono font-bold text-rose-700">
                ₹{parseFloat(selectedBranch.pending_cash_balance).toFixed(2)}
              </span>
            </p>

            <form onSubmit={handleSettleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Settlement Amount (INR) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={selectedBranch.pending_cash_balance}
                  required
                  value={amountSettled}
                  onChange={(e) => setAmountSettled(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Payment Reference / Transaction / Receipt No *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. NEFT-902834190 or CASH-RC-101"
                  value={paymentRefNo}
                  onChange={(e) => setPaymentRefNo(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono uppercase"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Payment Mode
                </label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="BANK_TRANSFER">Bank Transfer (NEFT / RTGS / IMPS)</option>
                  <option value="CASH_DEPOSIT">Cash Handover / Bank Deposit Slip</option>
                  <option value="UPI">Company UPI</option>
                  <option value="CHEQUE">Cheque / Demand Draft</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Settlement Remarks / Audit Note
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Full settlement received by Head Office Accounts..."
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowSettleModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-700 cursor-pointer shadow-xs disabled:opacity-60"
                >
                  {submitting ? 'Recording...' : 'Confirm Cash Settlement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Passbook / Ledger Statement Modal */}
      {statementModalBranch && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 p-6 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Branch Cash Passbook Statement — {statementModalBranch.branch_name}
                </h2>
                <p className="text-xs text-slate-500 font-mono">
                  Code: {statementModalBranch.branch_code} | City: {statementModalBranch.city} | Coordinator: {statementModalBranch.coordinator_name || 'N/A'}
                </p>
              </div>
              <button
                onClick={() => setStatementModalBranch(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingStatement ? (
              <div className="py-16 text-center text-slate-400 text-xs">
                <span className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin inline-block mr-2"></span>
                Generating passbook statement...
              </div>
            ) : statementData ? (
              <>
                {/* Statement Summary Ribbon */}
                <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl mb-4 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-500 block uppercase">Total Settled</span>
                    <strong className="text-sm font-mono text-emerald-700 font-bold">
                      ₹{statementData.total_settled_amount.toFixed(2)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block uppercase">Current Pending Balance</span>
                    <strong className={`text-sm font-mono font-bold ${statementData.current_pending_balance > 0 ? 'text-red-700' : 'text-slate-800'}`}>
                      ₹{statementData.current_pending_balance.toFixed(2)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block uppercase">Total Entries</span>
                    <strong className="text-sm font-mono text-slate-700 font-bold">
                      {statementData.statement?.length || 0} Records
                    </strong>
                  </div>
                </div>

                {/* Chronological Passbook Table */}
                <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100/80 border-b border-slate-200 font-semibold text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Ref No</th>
                        <th className="py-2.5 px-3">Description</th>
                        <th className="py-2.5 px-3 text-right text-emerald-700">Cash In (+)</th>
                        <th className="py-2.5 px-3 text-right text-blue-700">Settled to HO (-)</th>
                        <th className="py-2.5 px-3 text-right">Running Balance (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {statementData.statement?.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            No cash transactions recorded yet for this branch.
                          </td>
                        </tr>
                      ) : (
                        statementData.statement?.map((tx, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                              {formatDateTime(tx.date)}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-semibold text-slate-700 whitespace-nowrap">
                              {tx.ref_no}
                            </td>
                            <td className="py-2.5 px-3 text-slate-800">
                              {tx.description}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                              {tx.credit > 0 ? `+ ₹${tx.credit.toFixed(2)}` : '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-blue-700 whitespace-nowrap">
                              {tx.debit > 0 ? `- ₹${tx.debit.toFixed(2)}` : '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                              ₹{tx.running_balance.toFixed(2)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setStatementModalBranch(null)}
                    className="px-4 py-2 bg-slate-800 text-white rounded-lg text-xs font-semibold hover:bg-slate-900 cursor-pointer shadow-xs"
                  >
                    Close Statement
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Printable Cash Settlement Voucher Modal */}
      {voucherSettlement && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-200 p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                Official Settlement Voucher #SET-{voucherSettlement.id}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Voucher
                </button>
                <button
                  type="button"
                  onClick={() => setVoucherSettlement(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Voucher Content */}
            <div id="printable-area" className="p-6 bg-white border border-slate-300 rounded-xl text-slate-900">
              <div className="border-b-2 border-slate-900 pb-3 mb-4 text-center">
                <h1 className="text-lg font-bold uppercase tracking-tight text-slate-900">
                  Balaji Security Services Pvt. Ltd.
                </h1>
                <p className="text-[11px] text-slate-500 uppercase tracking-wider">
                  Branch Financial Cash Settlement / Deposit Voucher
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs mb-4 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div>
                  <p><span className="text-slate-500">Voucher No:</span> <strong className="font-mono">SET-{voucherSettlement.id}</strong></p>
                  <p><span className="text-slate-500">Branch:</span> <strong>{voucherSettlement.branch?.name || `Branch #${voucherSettlement.branch_id}`}</strong></p>
                  <p><span className="text-slate-500">City / State:</span> {voucherSettlement.branch?.city || 'Indore'}</p>
                </div>
                <div>
                  <p><span className="text-slate-500">Settled At:</span> <strong className="font-mono">{formatDateTime(voucherSettlement.settled_at)}</strong></p>
                  <p><span className="text-slate-500">Payment Mode:</span> <strong className="text-blue-900">{voucherSettlement.payment_mode}</strong></p>
                  <p><span className="text-slate-500">Transaction / Ref No:</span> <strong className="font-mono">{voucherSettlement.payment_ref_no}</strong></p>
                </div>
              </div>

              <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl mb-4 text-center">
                <span className="text-xs text-emerald-800 font-semibold uppercase block">Amount Settled to HO</span>
                <strong className="text-2xl font-mono font-bold text-emerald-700">
                  ₹{parseFloat(voucherSettlement.amount_settled).toFixed(2)}
                </strong>
                <p className="text-[11px] text-slate-500 mt-1">
                  Remaining Branch Cash Balance: <strong className="font-mono text-slate-800">₹{parseFloat(voucherSettlement.remaining_balance).toFixed(2)}</strong>
                </p>
              </div>

              {voucherSettlement.remarks && (
                <div className="mb-6 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                  <span className="font-semibold text-slate-500 block mb-0.5">Remarks / Audit Note:</span>
                  <p className="text-slate-800 italic">{voucherSettlement.remarks}</p>
                </div>
              )}

              {/* Signature Boxes */}
              <div className="grid grid-cols-2 gap-8 pt-8 border-t border-slate-200 text-xs text-center mt-6">
                <div>
                  <div className="border-b border-slate-400 pb-8 mb-1"></div>
                  <strong className="block text-slate-800 font-semibold">Deposited By (Branch Coordinator / Manager)</strong>
                  <span className="text-[10px] text-slate-400">Signature & Date</span>
                </div>
                <div>
                  <div className="border-b border-slate-400 pb-8 mb-1"></div>
                  <strong className="block text-slate-800 font-semibold">Received & Verified By (HO Accounts / Admin)</strong>
                  <span className="text-[10px] text-slate-400">Authorized Signature & Seal</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
