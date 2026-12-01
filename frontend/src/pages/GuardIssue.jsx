import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  UserCheck,
  Plus,
  Printer,
  RotateCcw,
  Search,
  AlertCircle,
  FileText,
  CreditCard,
  Building,
  CheckSquare,
  Square,
  Tag,
  X,
  Layers,
  Clock,
  Sparkles,
} from 'lucide-react';
import api from '../api/axios';
import StatusBadge from '../components/common/StatusBadge';
import PrintableReceipt from '../components/common/PrintableReceipt';
import { formatDate } from '../utils/date';

export default function GuardIssue() {
  const { user, isHOAdmin, isBranchManager } = useAuth();
  const [issues, setIssues] = useState([]);
  const [branchStock, setBranchStock] = useState([]);
  const [effectiveItems, setEffectiveItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingStock, setLoadingStock] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [printableIssue, setPrintableIssue] = useState(null);

  // Duplicate Check State
  const [guardCheckResult, setGuardCheckResult] = useState(null);
  const [checkingTicket, setCheckingTicket] = useState(false);

  // Form states
  const [guardTicketNo, setGuardTicketNo] = useState('');
  const [guardName, setGuardName] = useState('');
  const [guardPhone, setGuardPhone] = useState('');
  const [siteName, setSiteName] = useState('');
  const [remarks, setRemarks] = useState('');
  const [paymentMode, setPaymentMode] = useState('FULL_CASH');
  const [cashPaidNow, setCashPaidNow] = useState('');
  const [installmentCount, setInstallmentCount] = useState(2);
  const [focReason, setFocReason] = useState('');
  const [otherCharges, setOtherCharges] = useState('');
  const [guardStatus, setGuardStatus] = useState('ACTIVE');

  // Multi-item selections: { [master_item_id]: { selected: bool, qty: number, unit_price: number } }
  const [itemSelections, setItemSelections] = useState({});
  const [itemSearch, setItemSearch] = useState('');

  // Return uniform modal state
  const [returnMasterItemId, setReturnMasterItemId] = useState('');
  const [returnQty, setReturnQty] = useState(1);
  const [returnGuardTicket, setReturnGuardTicket] = useState('');
  const [returnNotes, setReturnNotes] = useState('');

  useEffect(() => {
    fetchGuardIssues();
    loadBranchStockAndPricing();
  }, [user]);

  const fetchGuardIssues = async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/guard-issues/');
      setIssues(res.data);
    } catch (err) {
      setError('Failed to fetch guard uniform issues.');
    } finally {
      setLoading(false);
    }
  };

  const loadBranchStockAndPricing = async () => {
    const branchId = user?.branch_id || (issues.length > 0 ? issues[0].branch_id : 1);
    if (!branchId) return;

    try {
      setLoadingStock(true);
      const [stockRes, priceRes] = await Promise.all([
        api.get(`/api/inventory/branch/${branchId}`),
        api.get(`/api/pricing/effective/${branchId}`),
      ]);
      setBranchStock(stockRes.data);
      setEffectiveItems(priceRes.data);

      // Initialize selections map
      const map = {};
      priceRes.data.forEach((p) => {
        map[p.master_item_id] = {
          selected: false,
          qty: 1,
          unit_price: parseFloat(p.effective_price),
        };
      });
      setItemSelections(map);
    } catch (err) {
      console.error('Failed to load branch stock & dynamic pricing', err);
    } finally {
      setLoadingStock(false);
    }
  };

  const checkGuardTicket = async (ticket) => {
    const clean = (ticket || '').trim();
    if (!clean) {
      setGuardCheckResult(null);
      return;
    }
    try {
      setCheckingTicket(true);
      const res = await api.get(`/api/guard-issues/check/${encodeURIComponent(clean)}`);
      setGuardCheckResult(res.data);
      if (res.data.exists) {
        if (!guardName && res.data.guard_name) setGuardName(res.data.guard_name);
        if (!guardPhone && res.data.guard_phone) setGuardPhone(res.data.guard_phone);
      }
    } catch (err) {
      console.error('Failed to check guard history', err);
    } finally {
      setCheckingTicket(false);
    }
  };

  // Combine branch stock with effective pricing
  const availableInventory = effectiveItems.map((item) => {
    const stockRow = branchStock.find((s) => s.master_item_id === item.master_item_id);
    const branchQty = stockRow ? stockRow.quantity_available : 0;
    return {
      ...item,
      branch_qty: branchQty,
    };
  });

  const toggleItemSelection = (masterItemId, maxQty) => {
    if (maxQty <= 0) return;
    setItemSelections((prev) => {
      const current = prev[masterItemId] || { selected: false, qty: 1, unit_price: 0 };
      return {
        ...prev,
        [masterItemId]: {
          ...current,
          selected: !current.selected,
          qty: current.selected ? current.qty : Math.min(Math.max(current.qty, 1), maxQty),
        },
      };
    });
  };

  const handleQtyChange = (masterItemId, qtyVal, maxQty) => {
    const parsed = parseInt(qtyVal, 10);
    const validQty = isNaN(parsed) ? 0 : Math.min(Math.max(parsed, 0), maxQty);
    setItemSelections((prev) => {
      const current = prev[masterItemId] || { selected: false, qty: 0, unit_price: 0 };
      return {
        ...prev,
        [masterItemId]: {
          ...current,
          qty: validQty,
          selected: validQty > 0 ? true : current.selected,
        },
      };
    });
  };

  // Live Calculations
  let selectedCount = 0;
  let totalUnits = 0;
  let uniformItemsTotal = 0;

  Object.entries(itemSelections).forEach(([id, sel]) => {
    if (sel.selected && sel.qty > 0) {
      selectedCount += 1;
      totalUnits += sel.qty;
      uniformItemsTotal += sel.qty * sel.unit_price;
    }
  });

  const otherChargesNum = parseFloat(otherCharges) || 0;
  const grandTotalAmount = uniformItemsTotal + otherChargesNum;
  const installmentAmount = (grandTotalAmount / 2).toFixed(2);

  const filteredItems = availableInventory.filter((it) => {
    if (itemSearch.trim()) {
      const q = itemSearch.toLowerCase();
      return (
        it.item_name.toLowerCase().includes(q) ||
        it.size.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleSelectFullKit = () => {
    const targetCategories = ['shirt', 'pant', 'shoe', 'cap', 'belt', 'lanyard', 'whistle'];
    const chosenItemIds = new Set();
    const updatedSelections = { ...itemSelections };

    targetCategories.forEach((cat) => {
      const matched = availableInventory.find(
        (it) => it.item_name.toLowerCase().includes(cat) && it.branch_qty > 0 && !chosenItemIds.has(it.master_item_id)
      );
      if (matched) {
        chosenItemIds.add(matched.master_item_id);
        updatedSelections[matched.master_item_id] = {
          ...updatedSelections[matched.master_item_id],
          selected: true,
          qty: 1,
        };
      }
    });

    setItemSelections(updatedSelections);
    if (chosenItemIds.size > 0) {
      setSuccess(`Pre-selected Full Uniform Kit (${chosenItemIds.size} standard items from available branch stock).`);
    } else {
      setError('Insufficient branch stock to pre-select full uniform kit items.');
    }
  };

  const cashPaidNumeric = parseFloat(cashPaidNow) || 0;
  const remainingAfterCash = Math.max(0, grandTotalAmount - cashPaidNumeric);
  const flexInstallmentAmount = installmentCount > 0 ? (remainingAfterCash / installmentCount).toFixed(2) : '0.00';

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const itemsToSubmit = [];
    Object.entries(itemSelections).forEach(([id, sel]) => {
      if (sel.selected && sel.qty > 0) {
        itemsToSubmit.push({
          master_item_id: parseInt(id, 10),
          qty: sel.qty,
          unit_price: sel.unit_price,
        });
      }
    });

    if (itemsToSubmit.length === 0) {
      setError('Please select at least one uniform item with quantity > 0.');
      return;
    }

    if (paymentMode === 'FOC' && (!focReason || !focReason.trim())) {
      setError('Mandatory reason required for Free of Cost (FOC) issuance.');
      return;
    }

    if (paymentMode === 'PARTIAL_CASH_AND_SALARY') {
      if (cashPaidNumeric >= grandTotalAmount) {
        setError('For partial cash, cash paid must be less than total amount (or choose Full Cash).');
        return;
      }
      if (installmentCount < 1 || installmentCount > 6) {
        setError('Installments must be between 1 and 6 months.');
        return;
      }
    }

    try {
      const payload = {
        guard_ticket_no: guardTicketNo.trim(),
        guard_name: guardName.trim(),
        guard_phone: guardPhone.trim() || undefined,
        site_name: siteName.trim() || undefined,
        remarks: remarks.trim() || undefined,
        guard_status: guardStatus,
        uniform_amount: uniformItemsTotal,
        other_charges: otherChargesNum,
        total_amount: grandTotalAmount,
        payment_mode: paymentMode,
        cash_paid_now: paymentMode === 'PARTIAL_CASH_AND_SALARY' ? cashPaidNumeric : (paymentMode === 'FULL_CASH' ? grandTotalAmount : 0),
        installment_count: paymentMode === 'PARTIAL_CASH_AND_SALARY' ? installmentCount : (paymentMode === 'SALARY_2_MONTH_SPLIT' ? 2 : 0),
        foc_reason: paymentMode === 'FOC' ? focReason.trim() : undefined,
        items: itemsToSubmit,
      };

      const res = await api.post('/api/guard-issues/', payload);
      setSuccess(`Uniform successfully issued to Guard ${guardName} (${guardTicketNo}).`);
      setShowIssueModal(false);
      resetIssueForm();
      fetchGuardIssues();
      loadBranchStockAndPricing();
      setPrintableIssue(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to issue uniform.');
    }
  };

  const resetIssueForm = () => {
    setGuardTicketNo('');
    setGuardName('');
    setGuardPhone('');
    setSiteName('');
    setRemarks('');
    setPaymentMode('FULL_CASH');
    setCashPaidNow('');
    setInstallmentCount(2);
    setFocReason('');
    const map = {};
    effectiveItems.forEach((p) => {
      map[p.master_item_id] = {
        selected: false,
        qty: 1,
        unit_price: parseFloat(p.effective_price),
      };
    });
    setItemSelections(map);
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!returnMasterItemId || returnQty <= 0) {
      setError('Please select an item and enter quantity > 0.');
      return;
    }

    const branchId = user?.branch_id || (issues.length > 0 ? issues[0].branch_id : 1);
    try {
      await api.post(`/api/inventory/branch/${branchId}/return`, {
        master_item_id: parseInt(returnMasterItemId, 10),
        qty: parseInt(returnQty, 10),
        guard_ticket_no: returnGuardTicket.trim() || undefined,
        notes: returnNotes.trim() || undefined,
      });

      setSuccess(`Logged return of ${returnQty} used items into Returned/Used stock.`);
      setShowReturnModal(false);
      setReturnMasterItemId('');
      setReturnQty(1);
      setReturnGuardTicket('');
      setReturnNotes('');
      loadBranchStockAndPricing();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to record returned stock.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Guard Uniform Issuance & Protocol
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Active Duty Deployment
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Issue uniform sets directly to security guards with instant receipt generation, 2-month 50-50 salary deductions, or HO FOC waivers.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setShowReturnModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Log Used Return
          </button>
          <button
            onClick={() => {
              setShowIssueModal(true);
              loadBranchStockAndPricing();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Issue Uniform to Guard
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
          <UserCheck className="w-4 h-4 shrink-0" />
          {success}
        </div>
      )}

      {/* Issues Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Guard Issuance Records
          </h2>
          <span className="text-xs text-slate-500 font-medium">
            {issues.length} Issuances Logged
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100/70 text-slate-600 font-semibold border-b border-slate-200">
                <th className="py-2.5 px-4">Ticket No</th>
                <th className="py-2.5 px-4">Guard Name</th>
                <th className="py-2.5 px-4">Site Location</th>
                <th className="py-2.5 px-4">Payment Protocol</th>
                <th className="py-2.5 px-4 text-right">Total Amount</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Issued Date</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Loading Issuance Log...
                  </td>
                </tr>
              ) : issues.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No uniforms issued yet.
                  </td>
                </tr>
              ) : (
                issues.map((iss) => (
                  <tr key={iss.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      {iss.guard_ticket_no}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900">
                      {iss.guard_name}
                      {iss.guard_phone && (
                        <span className="block text-[11px] font-normal text-slate-500">
                          {iss.guard_phone}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {iss.site_name || 'General Deployment'}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={iss.payment_mode} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      ₹{parseFloat(iss.total_amount).toFixed(2)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={iss.status} />
                    </td>
                    <td className="py-3 px-4 text-slate-500 font-mono">
                      {formatDate(iss.issued_at)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setPrintableIssue(iss)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded font-medium transition cursor-pointer"
                        title="Print Receipt"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Receipt
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* UPGRADED MULTI-ITEM GUARD ISSUE MODAL */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:px-6 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 leading-tight">
                    Issue Uniform to Security Guard
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Select items from available branch stock with live total & salary deduction preview.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowIssueModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleIssueSubmit} className="flex-1 flex flex-col overflow-hidden">
              <div className="p-4 sm:px-6 space-y-4 overflow-y-auto flex-1">
                {/* Guard Profile Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Guard Ticket No *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. GT-8902"
                      value={guardTicketNo}
                      onChange={(e) => {
                        setGuardTicketNo(e.target.value);
                        if (guardCheckResult) setGuardCheckResult(null);
                      }}
                      onBlur={() => checkGuardTicket(guardTicketNo)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono uppercase font-semibold text-slate-900 focus:ring-1 focus:ring-emerald-600 outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Guard Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ramesh Kumar"
                      value={guardName}
                      onChange={(e) => setGuardName(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-medium focus:ring-1 focus:ring-emerald-600 outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 9876543210"
                      value={guardPhone}
                      onChange={(e) => setGuardPhone(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono text-slate-900 focus:ring-1 focus:ring-emerald-600 outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Client / Unit Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Reliance Smart / VIP Gate 1"
                      value={siteName}
                      onChange={(e) => setSiteName(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-1 focus:ring-emerald-600 outline-hidden font-medium"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Guard Status
                    </label>
                    <select
                      value={guardStatus}
                      onChange={(e) => setGuardStatus(e.target.value)}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-semibold text-xs focus:ring-1 focus:ring-emerald-600 outline-none"
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="REJOINING">Rejoining</option>
                      <option value="UNIFORM_RETURNED">Uniform Returned</option>
                      <option value="LEFT_LOSS">Left / Loss</option>
                      <option value="UNIFORM_NOT_ISSUED">Uniform Not Issued</option>
                    </select>
                  </div>
                </div>

                {/* Duplicate / Recent Issue Check Warning Banner */}
                {checkingTicket ? (
                  <div className="p-2.5 bg-slate-100 rounded-xl text-xs text-slate-500 flex items-center gap-2">
                    <span className="w-3.5 h-3.5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0"></span>
                    <span>Checking issue history for Guard Ticket <strong>{guardTicketNo}</strong>...</span>
                  </div>
                ) : guardCheckResult?.is_recent ? (
                  <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-amber-950 font-bold block">
                          ⚠️ Duplicate / Recent Uniform Issue Warning!
                        </strong>
                        <p className="text-[11px] text-amber-900 mt-0.5">
                          Guard <strong>{guardCheckResult.guard_name}</strong> was already issued uniform <strong>{guardCheckResult.days_ago} days ago</strong> on {formatDate(guardCheckResult.latest_issued_at)}.
                          {guardCheckResult.total_outstanding_balance > 0 && (
                            <span className="ml-1 text-red-700 font-bold">
                              (Pending Salary Deduction: ₹{guardCheckResult.total_outstanding_balance.toFixed(2)})
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowHistoryModal(true)}
                      className="px-3 py-1 bg-amber-200/90 hover:bg-amber-300 text-amber-950 font-bold text-xs rounded-lg transition whitespace-nowrap self-start sm:self-auto cursor-pointer shadow-xs"
                    >
                      View Past Issues ({guardCheckResult.past_issues?.length})
                    </button>
                  </div>
                ) : guardCheckResult?.exists ? (
                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-blue-950">
                        Existing Guard Profile: <strong>{guardCheckResult.guard_name}</strong>
                      </span>
                      <span className="text-slate-500 text-[11px]">
                        (Last issued {guardCheckResult.days_ago} days ago)
                      </span>
                      {guardCheckResult.total_outstanding_balance > 0 && (
                        <span className="text-red-700 font-bold ml-1">
                          | Pending Recovery: ₹{guardCheckResult.total_outstanding_balance.toFixed(2)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowHistoryModal(true)}
                      className="text-xs text-blue-700 hover:text-blue-900 font-bold underline cursor-pointer self-start sm:self-auto"
                    >
                      View History ({guardCheckResult.past_issues?.length})
                    </button>
                  </div>
                ) : null}

                {/* Optional Remarks */}
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Remarks / Issuance Notes (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. New recruit 1st uniform set / shift exchange..."
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 outline-hidden focus:ring-1 focus:ring-emerald-600"
                  />
                </div>

                {/* Payment Protocol Selector */}
                <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-800">
                      Payment Protocol & Recovery Terms
                    </label>
                    <span className="text-[11px] text-slate-400">
                      Matches Company Uniform Recovery Format
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                    <label
                      className={`p-2.5 rounded-lg border flex flex-col cursor-pointer transition ${
                        paymentMode === 'FULL_CASH'
                          ? 'bg-blue-50/70 border-blue-500 text-blue-900 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <input
                          type="radio"
                          name="guardPayMode"
                          value="FULL_CASH"
                          checked={paymentMode === 'FULL_CASH'}
                          onChange={(e) => setPaymentMode(e.target.value)}
                        />
                        <span>100% Cash / UPI</span>
                      </div>
                      <span className="text-[10px] text-slate-500 mt-1">
                        Collect full amount today.
                      </span>
                    </label>

                    <label
                      className={`p-2.5 rounded-lg border flex flex-col cursor-pointer transition ${
                        paymentMode === 'PARTIAL_CASH_AND_SALARY'
                          ? 'bg-amber-50/70 border-amber-500 text-amber-900 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <input
                          type="radio"
                          name="guardPayMode"
                          value="PARTIAL_CASH_AND_SALARY"
                          checked={paymentMode === 'PARTIAL_CASH_AND_SALARY'}
                          onChange={(e) => setPaymentMode(e.target.value)}
                        />
                        <span>Cash + Salary EMI</span>
                      </div>
                      <span className="text-[10px] text-slate-500 mt-1">
                        Pay part cash now + split balance over months.
                      </span>
                    </label>

                    <label
                      className={`p-2.5 rounded-lg border flex flex-col cursor-pointer transition ${
                        paymentMode === 'SALARY_2_MONTH_SPLIT'
                          ? 'bg-cyan-50/70 border-cyan-500 text-cyan-900 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <input
                          type="radio"
                          name="guardPayMode"
                          value="SALARY_2_MONTH_SPLIT"
                          checked={paymentMode === 'SALARY_2_MONTH_SPLIT'}
                          onChange={(e) => setPaymentMode(e.target.value)}
                        />
                        <span>100% Salary (50%-50%)</span>
                      </div>
                      <span className="text-[10px] text-slate-500 mt-1">
                        2 equal monthly salary deductions.
                      </span>
                    </label>

                    <label
                      className={`p-2.5 rounded-lg border flex flex-col cursor-pointer transition ${
                        paymentMode === 'FOC'
                          ? 'bg-purple-50/70 border-purple-500 text-purple-900 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <input
                          type="radio"
                          name="guardPayMode"
                          value="FOC"
                          checked={paymentMode === 'FOC'}
                          onChange={(e) => setPaymentMode(e.target.value)}
                        />
                        <span>Free of Cost (FOC)</span>
                      </div>
                      <span className="text-[10px] text-slate-500 mt-1">
                        Mandatory justification; HO approval.
                      </span>
                    </label>
                  </div>

                  {/* Partial Cash + Installments Configuration Box */}
                  {paymentMode === 'PARTIAL_CASH_AND_SALARY' && (
                    <div className="p-3 bg-amber-50/50 border border-amber-200 rounded-xl space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block font-bold text-amber-900 mb-1">
                            Cash Paid in Advance Today (₹)
                          </label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="0"
                              max={grandTotalAmount}
                              step="0.01"
                              placeholder="0.00"
                              value={cashPaidNow}
                              onChange={(e) => setCashPaidNow(e.target.value)}
                              className="w-full pl-6 pr-2.5 py-1.5 border border-amber-300 rounded-lg bg-white font-mono font-bold text-slate-900 focus:ring-1 focus:ring-amber-600 outline-hidden"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block font-bold text-amber-900 mb-1">
                            Salary Installment Period
                          </label>
                          <select
                            value={installmentCount}
                            onChange={(e) => setInstallmentCount(parseInt(e.target.value, 10))}
                            className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg bg-white font-semibold text-slate-900 focus:ring-1 focus:ring-amber-600 outline-hidden text-xs"
                          >
                            <option value={1}>1 Month (Full balance next salary)</option>
                            <option value={2}>2 Months (50% - 50% split)</option>
                            <option value={3}>3 Months (33% monthly split)</option>
                            <option value={4}>4 Months</option>
                            <option value={5}>5 Months</option>
                            <option value={6}>6 Months</option>
                          </select>
                        </div>
                      </div>

                      {/* Live EMI Breakdown */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-200/60 text-xs">
                        <span className="text-amber-800">
                          Cash Now: <strong className="font-mono font-bold text-amber-900">₹{cashPaidNumeric.toFixed(2)}</strong>
                        </span>
                        <span className="text-amber-800">
                          Remaining Recovery: <strong className="font-mono font-bold text-red-700">₹{remainingAfterCash.toFixed(2)}</strong>
                        </span>
                        <span className="bg-amber-100 text-amber-900 px-2.5 py-0.5 rounded-full font-bold text-[11px] font-mono">
                          Monthly Salary Deduction: ₹{flexInstallmentAmount} / month ({installmentCount} installments)
                        </span>
                      </div>
                    </div>
                  )}

                  {paymentMode === 'FOC' && (
                    <div className="mt-2.5 pt-2 border-t border-purple-100">
                      <label className="block text-xs font-bold text-purple-900 mb-1">
                        FOC Justification / Reason * (Mandatory for Head Office Audit)
                      </label>
                      <textarea
                        rows={2}
                        required
                        placeholder="e.g. Director approved complimentary uniform for VIP event deployment..."
                        value={focReason}
                        onChange={(e) => setFocReason(e.target.value)}
                        className="w-full p-2 bg-purple-50/30 border border-purple-300 rounded-lg text-xs text-slate-900 outline-hidden focus:ring-1 focus:ring-purple-600"
                      />
                    </div>
                  )}
                </div>

                {/* Items Multi-Select Checklist Table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
                  <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Select Uniform Items (Branch Stock)
                      </span>
                      <button
                        type="button"
                        onClick={handleSelectFullKit}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-md text-[11px] font-bold shadow-2xs transition cursor-pointer"
                        title="Auto-select standard uniform kit items with available stock"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Select Full Uniform Kit (1-Click)
                      </button>
                    </div>

                    <div className="relative w-48">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search items..."
                        value={itemSearch}
                        onChange={(e) => setItemSearch(e.target.value)}
                        className="w-full pl-8 pr-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md focus:ring-1 focus:ring-emerald-600 outline-hidden"
                      />
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-100/70 text-slate-600 font-semibold sticky top-0 z-10 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3 w-10 text-center">Select</th>
                          <th className="py-2 px-3">Item & Size</th>
                          <th className="py-2 px-3 text-center">Branch Stock</th>
                          <th className="py-2 px-3 text-right">Branch Price (₹)</th>
                          <th className="py-2 px-3 text-right w-24">Issue Qty</th>
                          <th className="py-2 px-4 text-right w-28">Total (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {loadingStock ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">
                              Loading branch stock...
                            </td>
                          </tr>
                        ) : filteredItems.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">
                              No matching items found in branch inventory.
                            </td>
                          </tr>
                        ) : (
                          filteredItems.map((item) => {
                            const sel = itemSelections[item.master_item_id] || {
                              selected: false,
                              qty: 0,
                              unit_price: parseFloat(item.effective_price),
                            };
                            const isOutOfStock = item.branch_qty <= 0;
                            const lineTotal = sel.selected ? sel.qty * sel.unit_price : 0;

                            return (
                              <tr
                                key={item.master_item_id}
                                className={`transition ${
                                  sel.selected
                                    ? 'bg-emerald-50/50 hover:bg-emerald-50'
                                    : isOutOfStock
                                    ? 'opacity-40 bg-slate-50'
                                    : 'hover:bg-slate-50/60'
                                }`}
                              >
                                <td className="py-2 px-3 text-center">
                                  <input
                                    type="checkbox"
                                    disabled={isOutOfStock}
                                    checked={sel.selected}
                                    onChange={() =>
                                      toggleItemSelection(item.master_item_id, item.branch_qty)
                                    }
                                    className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer disabled:cursor-not-allowed"
                                  />
                                </td>
                                <td className="py-2 px-3 font-semibold text-slate-900">
                                  {item.item_name}{' '}
                                  <span className="px-1.5 py-0.5 rounded font-mono font-medium text-[10px] bg-slate-100 text-slate-700 border border-slate-200">
                                    {item.size}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-center">
                                  <span
                                    className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold ${
                                      item.branch_qty <= 2
                                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {item.branch_qty} in stock
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-slate-800">
                                  ₹{sel.unit_price.toFixed(2)}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  <input
                                    type="number"
                                    min="1"
                                    max={item.branch_qty}
                                    disabled={!sel.selected || isOutOfStock}
                                    value={sel.selected ? sel.qty : ''}
                                    placeholder={isOutOfStock ? '0' : '1'}
                                    onChange={(e) =>
                                      handleQtyChange(item.master_item_id, e.target.value, item.branch_qty)
                                    }
                                    className="w-16 px-2 py-1 text-right font-mono font-bold border border-slate-200 rounded bg-white disabled:bg-slate-100 disabled:text-slate-400 text-xs focus:ring-1 focus:ring-emerald-600 outline-hidden"
                                  />
                                </td>
                                <td className="py-2 px-4 text-right font-mono font-bold text-slate-900">
                                  {sel.selected && sel.qty > 0 ? (
                                    <span className="text-emerald-700">₹{lineTotal.toFixed(2)}</span>
                                  ) : (
                                    <span className="text-slate-300">-</span>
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
              </div>

              {/* STICKY BOTTOM SUMMARY BAR */}
              <div className="p-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Selected Items</span>
                    <strong className="text-xs font-bold text-slate-900">
                      {selectedCount} items ({totalUnits} units)
                    </strong>
                  </div>

                  <div className="border-l border-slate-200 pl-4">
                    <span className="text-[10px] text-slate-500 block">Uniform Items</span>
                    <strong className="text-xs font-bold text-slate-800 font-mono">
                      ₹{uniformItemsTotal.toFixed(2)}
                    </strong>
                  </div>

                  <div className="border-l border-slate-200 pl-4 flex items-center gap-1.5">
                    <div>
                      <span className="text-[10px] font-bold text-slate-700 block">+ Other Charges:</span>
                      <input
                        type="number"
                        min="0"
                        placeholder="₹0.00"
                        value={otherCharges}
                        onChange={(e) => setOtherCharges(e.target.value)}
                        className="w-20 px-2 py-1 text-xs border border-slate-300 rounded font-mono font-bold bg-white focus:ring-1 focus:ring-emerald-600 outline-none"
                      />
                    </div>
                  </div>

                  <div className="border-l border-slate-200 pl-4 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
                    <span className="text-[10px] text-emerald-800 font-bold block">Grand Deduction Total</span>
                    <strong className="text-sm font-bold text-emerald-700 font-mono">
                      ₹{grandTotalAmount.toFixed(2)}
                    </strong>
                  </div>

                  {paymentMode === 'SALARY_2_MONTH_SPLIT' && grandTotalAmount > 0 && (
                    <div className="border-l border-slate-200 pl-4 bg-cyan-50 px-2 py-1 rounded border border-cyan-200">
                      <span className="text-[10px] text-cyan-800 font-bold block">
                        50%-50% Monthly Deduction:
                      </span>
                      <strong className="text-xs font-mono text-cyan-900">
                        Month 1: ₹{installmentAmount} + Month 2: ₹{installmentAmount}
                      </strong>
                    </div>
                  )}

                  {paymentMode === 'PARTIAL_CASH_AND_SALARY' && grandTotalAmount > 0 && (
                    <div className="border-l border-slate-200 pl-4 bg-amber-50 px-2.5 py-1 rounded border border-amber-200">
                      <span className="text-[10px] text-amber-800 font-bold block">
                        Cash: ₹{cashPaidNumeric.toFixed(2)} | Balance: ₹{remainingAfterCash.toFixed(2)}
                      </span>
                      <strong className="text-xs font-mono text-amber-900">
                        {installmentCount}x Monthly EMI: ₹{flexInstallmentAmount} / mo
                      </strong>
                    </div>
                  )}

                  {paymentMode === 'FULL_CASH' && grandTotalAmount > 0 && (
                    <div className="border-l border-slate-200 pl-4 bg-blue-50 px-2 py-1 rounded border border-blue-200">
                      <span className="text-[10px] text-blue-800 font-bold block">Cash to Collect:</span>
                      <strong className="text-xs font-mono text-blue-900">
                        ₹{grandTotalAmount.toFixed(2)} (Cash in Hand)
                      </strong>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowIssueModal(false)}
                    className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-semibold transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={selectedCount === 0 || totalUnits === 0}
                    className="inline-flex items-center gap-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-lg text-xs font-bold shadow-sm transition cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Confirm Uniform Issue
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Used Uniform Return Modal */}
      {showReturnModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-xl shadow-2xl border border-slate-200 p-6">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Log Returned / Used Uniform
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Return stock from resigned or rotated guards into branch Used Inventory without adding to fresh stock.
            </p>

            <form onSubmit={handleReturnSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Uniform Item *
                </label>
                <select
                  required
                  value={returnMasterItemId}
                  onChange={(e) => setReturnMasterItemId(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="">Select Item & Size...</option>
                  {effectiveItems.map((mi) => (
                    <option key={mi.master_item_id} value={mi.master_item_id}>
                      {mi.item_name} (Size: {mi.size})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Quantity Returned *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={returnQty}
                  onChange={(e) => setReturnQty(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Guard Ticket No (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. GT-8902"
                  value={returnGuardTicket}
                  onChange={(e) => setReturnGuardTicket(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono uppercase"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Condition & Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Good condition, laundered / minor wear on collar..."
                  value={returnNotes}
                  onChange={(e) => setReturnNotes(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowReturnModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-slate-800 text-white font-semibold rounded-lg hover:bg-slate-900 cursor-pointer shadow-xs"
                >
                  Save Returned Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Guard Issue Past History Modal */}
      {showHistoryModal && guardCheckResult && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 p-6 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Guard Past Issue History — {guardCheckResult.guard_name}
                </h2>
                <p className="text-xs text-slate-500 font-mono">
                  Ticket No: {guardTicketNo} {guardCheckResult.guard_phone ? `| Phone: ${guardCheckResult.guard_phone}` : ''}
                </p>
              </div>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {guardCheckResult.total_outstanding_balance > 0 && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between">
                <span>⚠️ Total Pending Recovery Balance from Salary:</span>
                <strong className="font-mono text-sm text-red-900 font-bold">
                  ₹{guardCheckResult.total_outstanding_balance.toFixed(2)}
                </strong>
              </div>
            )}

            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Branch</th>
                    <th className="py-2.5 px-3">Items Summary</th>
                    <th className="py-2.5 px-3">Payment</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {guardCheckResult.past_issues?.map((pi) => (
                    <tr key={pi.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {formatDate(pi.issued_at)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">
                        {pi.branch_name || `Branch #${pi.branch_id}`}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {pi.items_summary}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                          {pi.payment_mode}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        ₹{pi.total_amount.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusBadge status={pi.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-2 bg-slate-800 text-white rounded-lg text-xs font-semibold hover:bg-slate-900 cursor-pointer shadow-xs"
              >
                Close History
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {printableIssue && (
        <PrintableReceipt
          issue={printableIssue}
          onClose={() => setPrintableIssue(null)}
        />
      )}
    </div>
  );
}
