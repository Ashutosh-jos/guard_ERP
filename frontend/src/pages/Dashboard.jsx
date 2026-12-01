import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import {
  Boxes,
  Send,
  UserCheck,
  Wallet,
  AlertTriangle,
  ExternalLink,
  ArrowUpRight,
  TrendingUp,
  Clock,
  ShieldCheck,
  CheckCircle2,
  X,
  Building2,
  FileSpreadsheet,
} from 'lucide-react';
import api from '../api/axios';
import StatusBadge from '../components/common/StatusBadge';
import { getWhatsAppUrl } from '../utils/whatsapp';
import { formatDate, formatDateTime } from '../utils/date';
import MasterExcelExportModal from '../components/common/MasterExcelExportModal';

export default function Dashboard() {
  const { user, isHOAdmin, isBranchManager, isAccounts } = useAuth();
  const [stats, setStats] = useState({
    masterItemsCount: 0,
    dispatchesInTransit: 0,
    pendingCashTotal: 0,
    pendingFocCount: 0,
    branchStockCount: 0,
  });
  const [overdueDispatches, setOverdueDispatches] = useState([]);
  const [overdueBranchFilter, setOverdueBranchFilter] = useState('');
  const [recentDispatches, setRecentDispatches] = useState([]);
  const [loading, setLoading] = useState(true);

  // Master 26-Sheet Workbook Modal
  const [showMasterModal, setShowMasterModal] = useState(false);

  // KPI Drilldown Modal State
  const [detailModal, setDetailModal] = useState(null);
  const [masterItemsList, setMasterItemsList] = useState([]);
  const [inTransitList, setInTransitList] = useState([]);
  const [branchLedgersList, setBranchLedgersList] = useState([]);
  const [pendingFocList, setPendingFocList] = useState([]);
  const [branchStockList, setBranchStockList] = useState([]);

  const overdueBranches = useMemo(() => {
    const map = new Map();
    overdueDispatches.forEach((d) => {
      const bId = d.branch_id || (d.branch && d.branch.id);
      if (bId && d.branch && !map.has(bId)) {
        map.set(bId, d.branch.name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [overdueDispatches]);

  const filteredOverdueDispatches = useMemo(() => {
    if (!overdueBranchFilter) return overdueDispatches;
    return overdueDispatches.filter(
      (d) => String(d.branch_id || (d.branch && d.branch.id)) === String(overdueBranchFilter)
    );
  }, [overdueDispatches, overdueBranchFilter]);

  const handleBulkWhatsApp = () => {
    if (filteredOverdueDispatches.length === 0) return;

    // Group dispatches by branch
    const branchMap = new Map();
    filteredOverdueDispatches.forEach((d) => {
      const bId = d.branch_id || (d.branch && d.branch.id);
      if (!branchMap.has(bId)) {
        branchMap.set(bId, {
          branch: d.branch,
          phone: d.branch?.coordinator_phone || d.branch?.phone || '',
          dispatches: [],
        });
      }
      branchMap.get(bId).dispatches.push(d);
    });

    branchMap.forEach((data) => {
      const branchName = data.branch?.name || 'Branch';
      const challanList = data.dispatches
        .map((d) => {
          const hours = Math.floor(
            (new Date() - new Date(d.dispatched_at)) / (1000 * 60 * 60)
          );
          return `• Challan *${d.challan_no}* (${hours}h overdue, ₹${parseFloat(d.total_value).toFixed(2)})`;
        })
        .join('\n');

      const waMessage = `*Balaji Group - Overdue Uniform Dispatch Notice*\n\nBranch: *${branchName}*\nYou have *${data.dispatches.length} dispatch(es)* pending receiving confirmation for over 24 hours:\n\n${challanList}\n\nPlease verify cartons and confirm receiving in the ERP portal immediately.`;

      const url = getWhatsAppUrl(data.phone, waMessage);
      window.open(url, '_blank');
    });
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    try {
      setLoading(true);

      // Fetch dispatches
      const dispRes = await api.get('/api/dispatches/');
      const allDispatches = dispRes.data;
      setRecentDispatches(allDispatches.slice(0, 5));

      const inTransit = allDispatches.filter((d) => d.status === 'IN_TRANSIT');
      setInTransitList(inTransit);

      // Check overdue dispatches (>= 24 hours)
      const now = new Date();
      const overdue = inTransit.filter((d) => {
        const diffHours = (now - new Date(d.dispatched_at)) / (1000 * 60 * 60);
        return diffHours >= 24;
      });
      setOverdueDispatches(overdue);

      let pendingCash = 0;
      let masterCount = 0;
      let branchStock = 0;
      let pendingFoc = 0;

      if (isHOAdmin) {
        // Fetch Master Inventory count
        const masterRes = await api.get('/api/inventory/master');
        masterCount = masterRes.data.length;
        setMasterItemsList(masterRes.data);

        // Fetch Branch Ledgers
        const ledgerRes = await api.get('/api/ledger/branches');
        pendingCash = ledgerRes.data.reduce(
          (sum, b) => sum + parseFloat(b.pending_cash_balance || 0),
          0
        );
        setBranchLedgersList(ledgerRes.data);

        // Fetch FOC requests count
        const focRes = await api.get('/api/foc/requests?status_filter=PENDING');
        pendingFoc = focRes.data.length;
        setPendingFocList(focRes.data);
      } else if (isBranchManager && user?.branch_id) {
        // Fetch Branch Inventory
        const stockRes = await api.get(`/api/inventory/branch/${user.branch_id}`);
        branchStock = stockRes.data.reduce((sum, item) => sum + item.quantity_available, 0);
        setBranchStockList(stockRes.data);

        // Fetch Branch Ledger (Own)
        const ledgerRes = await api.get('/api/ledger/branches');
        setBranchLedgersList(ledgerRes.data);
        if (ledgerRes.data.length > 0) {
          pendingCash = parseFloat(ledgerRes.data[0].pending_cash_balance || 0);
        }
      }

      setStats({
        masterItemsCount: masterCount,
        dispatchesInTransit: inTransit.length,
        pendingCashTotal: pendingCash,
        pendingFocCount: pendingFoc,
        branchStockCount: branchStock,
      });
    } catch (err) {
      console.error('Failed to load dashboard', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Welcome */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Welcome back, {user?.name}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isHOAdmin
              ? 'Head Office Central Dashboard — Full control over inventory, dispatches, FOC, and settlements.'
              : isBranchManager
              ? `${user?.branch?.name || 'Branch'} Dashboard — Monitor local stock, dispatches, and guard issuances.`
              : 'Payroll & Audit Overview — Track 2-month salary deduction installments and Excel exports.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(isHOAdmin || isAccounts) && (
            <button
              onClick={() => setShowMasterModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold shadow-xs transition cursor-pointer"
              title="Download Master 26-Sheet Review Excel Workbook"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Master 26-Sheet Excel
            </button>
          )}
          {isHOAdmin && (
            <Link
              to="/dispatches"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            >
              <Send className="w-3.5 h-3.5" />
              Create Dispatch
            </Link>
          )}
          {isBranchManager && (
            <Link
              to="/guard-issues"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Issue Uniform to Guard
            </Link>
          )}
        </div>
      </div>

      {/* KPI Cards Grid (Clickable Drilldown) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {isHOAdmin ? (
          <>
            <button
              onClick={() => setDetailModal('MASTER_ITEMS')}
              className="w-full text-left bg-white border border-slate-200 hover:border-blue-400 hover:shadow-md rounded-xl p-4 shadow-xs transition group cursor-pointer"
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-blue-600 transition">
                  HO Master Items
                </span>
                <Boxes className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-2 font-mono">
                {stats.masterItemsCount}
              </p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-slate-500">Size variants catalogued</span>
                <span className="text-[11px] font-semibold text-blue-600 group-hover:underline flex items-center gap-0.5">
                  View details <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>
            </button>

            <button
              onClick={() => setDetailModal('IN_TRANSIT')}
              className="w-full text-left bg-white border border-slate-200 hover:border-amber-400 hover:shadow-md rounded-xl p-4 shadow-xs transition group cursor-pointer"
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-amber-600 transition">
                  In Transit Dispatches
                </span>
                <Send className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-2 font-mono">
                {stats.dispatchesInTransit}
              </p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-slate-500">Awaiting branch receiving</span>
                <span className="text-[11px] font-semibold text-amber-600 group-hover:underline flex items-center gap-0.5">
                  View details <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>
            </button>

            <button
              onClick={() => setDetailModal('CASH_PAYABLE')}
              className="w-full text-left bg-white border border-slate-200 hover:border-emerald-400 hover:shadow-md rounded-xl p-4 shadow-xs transition group cursor-pointer"
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-emerald-600 transition">
                  Total Branch Cash Payable
                </span>
                <Wallet className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold text-emerald-700 mt-2 font-mono">
                ₹{stats.pendingCashTotal.toFixed(2)}
              </p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-slate-500">Pending HO settlement</span>
                <span className="text-[11px] font-semibold text-emerald-600 group-hover:underline flex items-center gap-0.5">
                  View details <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>
            </button>

            <button
              onClick={() => setDetailModal('PENDING_FOC')}
              className="w-full text-left bg-white border border-slate-200 hover:border-purple-400 hover:shadow-md rounded-xl p-4 shadow-xs transition group cursor-pointer"
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-purple-600 transition">
                  Pending FOC Requests
                </span>
                <CheckCircle2 className="w-4 h-4 text-purple-600" />
              </div>
              <p className="text-2xl font-bold text-purple-700 mt-2 font-mono">
                {stats.pendingFocCount}
              </p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-slate-500">Awaiting HO director approval</span>
                <span className="text-[11px] font-semibold text-purple-600 group-hover:underline flex items-center gap-0.5">
                  View details <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => setDetailModal('BRANCH_STOCK')}
              className="w-full text-left bg-white border border-slate-200 hover:border-blue-400 hover:shadow-md rounded-xl p-4 shadow-xs transition group cursor-pointer"
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-blue-600 transition">
                  Available Branch Stock
                </span>
                <Boxes className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-2 font-mono">
                {stats.branchStockCount}
              </p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-slate-500">Fresh units ready to issue</span>
                <span className="text-[11px] font-semibold text-blue-600 group-hover:underline flex items-center gap-0.5">
                  View details <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>
            </button>

            <button
              onClick={() => setDetailModal('IN_TRANSIT')}
              className="w-full text-left bg-white border border-slate-200 hover:border-amber-400 hover:shadow-md rounded-xl p-4 shadow-xs transition group cursor-pointer"
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-amber-600 transition">
                  Incoming Shipments
                </span>
                <Send className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-2 font-mono">
                {stats.dispatchesInTransit}
              </p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-slate-500">Ready to verify & receive</span>
                <span className="text-[11px] font-semibold text-amber-600 group-hover:underline flex items-center gap-0.5">
                  View details <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>
            </button>

            <button
              onClick={() => setDetailModal('CASH_PAYABLE')}
              className="w-full text-left bg-white border border-slate-200 hover:border-rose-400 hover:shadow-md rounded-xl p-4 shadow-xs transition group cursor-pointer"
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-rose-600 transition">
                  Pending Cash to HO
                </span>
                <Wallet className="w-4 h-4 text-rose-600" />
              </div>
              <p className="text-2xl font-bold text-rose-700 mt-2 font-mono">
                ₹{stats.pendingCashTotal.toFixed(2)}
              </p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-slate-500">View-only (Settled by HO only)</span>
                <span className="text-[11px] font-semibold text-rose-600 group-hover:underline flex items-center gap-0.5">
                  View details <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>
            </button>

            <button
              onClick={() => setDetailModal('LEDGER_PROTOCOL')}
              className="w-full text-left bg-white border border-slate-200 hover:border-emerald-400 hover:shadow-md rounded-xl p-4 shadow-xs transition group cursor-pointer"
            >
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-emerald-600 transition">
                  Ledger Protocol
                </span>
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-sm font-bold text-slate-800 mt-2">
                Strict ACID Mode
              </p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-slate-500">Zero stock leakage enforced</span>
                <span className="text-[11px] font-semibold text-emerald-600 group-hover:underline flex items-center gap-0.5">
                  Protocol details <ArrowUpRight className="w-3 h-3" />
                </span>
              </div>
            </button>
          </>
        )}
      </div>

      {/* 24-Hour Overdue Dispatches Alert Panel (for HO_ADMIN & Branch Manager) */}
      {overdueDispatches.length > 0 && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-5 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-amber-200 rounded-lg text-amber-900">
                <AlertTriangle className="w-5 h-5 text-amber-700 animate-bounce" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-amber-950 uppercase tracking-wide">
                  24-Hour Receiving Overdue Alert Engine
                </h2>
                <p className="text-xs text-amber-800">
                  The following dispatches have been in transit for more than 24 hours without branch confirmation.
                </p>
              </div>
            </div>

            {/* Branch Filter Dropdown, New Top Action Button & Count Badge */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Branch Filter Dropdown */}
              <select
                value={overdueBranchFilter}
                onChange={(e) => setOverdueBranchFilter(e.target.value)}
                className="bg-white border border-amber-300 text-amber-950 font-semibold text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-2xs"
              >
                <option value="">All Branches ({overdueDispatches.length})</option>
                {overdueBranches.map((b) => {
                  const count = overdueDispatches.filter(
                    (d) => String(d.branch_id || (d.branch && d.branch.id)) === String(b.id)
                  ).length;
                  return (
                    <option key={b.id} value={b.id}>
                      {b.name} ({count})
                    </option>
                  );
                })}
              </select>

              {/* New Top Action Button: Bulk WhatsApp to All */}
              <button
                onClick={handleBulkWhatsApp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-xs shadow-xs transition cursor-pointer"
                title="Send WhatsApp reminder with all pending challans to overdue branch coordinators"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>
                  {overdueBranchFilter
                    ? 'Send WhatsApp to Branch'
                    : `Send WhatsApp to All (${filteredOverdueDispatches.length})`}
                </span>
              </button>

              <span className="px-2.5 py-1.5 bg-amber-200 text-amber-900 text-xs font-bold rounded-lg font-mono">
                {filteredOverdueDispatches.length} Overdue
              </span>
            </div>
          </div>

          {/* List with Scrollbar */}
          <div className="divide-y divide-amber-200/60 bg-white border border-amber-200 rounded-lg overflow-hidden max-h-72 overflow-y-auto shadow-inner">
            {filteredOverdueDispatches.length === 0 ? (
              <div className="p-6 text-center text-xs text-amber-700 font-medium">
                No overdue dispatches found for the selected branch filter.
              </div>
            ) : (
              filteredOverdueDispatches.map((d) => {
                const hoursElapsed = Math.floor(
                  (new Date() - new Date(d.dispatched_at)) / (1000 * 60 * 60)
                );
                const waMessage = `*Balaji Group - Overdue Uniform Dispatch Notice*\n\nChallan *${d.challan_no}* sent to *${d.branch?.name}* is pending receiving for *${hoursElapsed} hours*.\n\nPlease verify cartons and confirm receiving in the ERP portal immediately.`;
                const targetPhone = d.branch?.coordinator_phone || d.branch?.phone || '';
                const waUrl = getWhatsAppUrl(targetPhone, waMessage);

                return (
                  <div
                    key={d.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-amber-50/40 transition"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Link
                          to="/dispatches"
                          className="font-mono font-bold text-blue-700 hover:text-blue-900 hover:underline text-sm flex items-center gap-1 group"
                          title="Click to view challan details"
                        >
                          <span>{d.challan_no}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-blue-500 group-hover:translate-x-0.5 transition-transform" />
                        </Link>
                        <span className="text-slate-400">→</span>
                        <span className="font-semibold text-slate-800">
                          {d.branch?.name} ({d.branch?.city})
                        </span>
                      </div>
                      <p className="text-slate-500">
                        Dispatched on: {formatDateTime(d.dispatched_at)} | Value: ₹{parseFloat(d.total_value).toFixed(2)}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 bg-amber-100 px-2.5 py-1 rounded-md text-[11px]">
                        <Clock className="w-3.5 h-3.5" />
                        {hoursElapsed} Hours Overdue
                      </span>

                      {/* WhatsApp 1-Click Reminder */}
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium text-xs shadow-xs transition"
                      >
                        <span>Send WhatsApp Reminder</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Recent Dispatches Section */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-blue-600" />
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-700">
              Recent Uniform Dispatches
            </h3>
          </div>
          <Link
            to="/dispatches"
            className="text-xs text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1"
          >
            View All Dispatches
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Challan No</th>
                <th className="py-3 px-4">Destination Branch</th>
                <th className="py-3 px-4 text-right">Value (INR)</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Dispatched At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentDispatches.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    No dispatches recorded yet.
                  </td>
                </tr>
              ) : (
                recentDispatches.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-mono font-bold text-blue-600">
                      <Link
                        to="/dispatches"
                        className="hover:underline hover:text-blue-800 flex items-center gap-1"
                        title="Click to view dispatch details"
                      >
                        {d.challan_no}
                        <ArrowUpRight className="w-3 h-3 text-slate-400" />
                      </Link>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {d.branch?.name || `Branch #${d.branch_id}`}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                      ₹{parseFloat(d.total_value).toFixed(2)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="py-3 px-4 text-slate-500 font-mono">
                      {formatDate(d.dispatched_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* KPI Detail Drilldown Modal */}
      {detailModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3">
                {detailModal === 'MASTER_ITEMS' && (
                  <>
                    <span className="p-2 bg-blue-100 text-blue-700 rounded-xl">
                      <Boxes className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        HO Master Inventory Catalogue
                      </h3>
                      <p className="text-xs text-slate-500">
                        Total {masterItemsList.length} unique size-wise uniform items catalogued at Head Office
                      </p>
                    </div>
                  </>
                )}
                {detailModal === 'IN_TRANSIT' && (
                  <>
                    <span className="p-2 bg-amber-100 text-amber-700 rounded-xl">
                      <Send className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        In-Transit Dispatches & Shipments
                      </h3>
                      <p className="text-xs text-slate-500">
                        {inTransitList.length} dispatch shipment(s) currently awaiting branch verification & receiving
                      </p>
                    </div>
                  </>
                )}
                {detailModal === 'CASH_PAYABLE' && (
                  <>
                    <span className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                      <Wallet className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Branch Cash Ledger Breakdown
                      </h3>
                      <p className="text-xs text-slate-500">
                        Total Pending Cash Balance: <span className="font-bold text-emerald-700">₹{stats.pendingCashTotal.toFixed(2)}</span> across branches
                      </p>
                    </div>
                  </>
                )}
                {detailModal === 'PENDING_FOC' && (
                  <>
                    <span className="p-2 bg-purple-100 text-purple-700 rounded-xl">
                      <CheckCircle2 className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Pending Free-of-Cost (FOC) Requests
                      </h3>
                      <p className="text-xs text-slate-500">
                        {pendingFocList.length} request(s) awaiting Head Office director approval
                      </p>
                    </div>
                  </>
                )}
                {detailModal === 'BRANCH_STOCK' && (
                  <>
                    <span className="p-2 bg-blue-100 text-blue-700 rounded-xl">
                      <Boxes className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Available Branch Stock Breakdown
                      </h3>
                      <p className="text-xs text-slate-500">
                        Total {stats.branchStockCount} fresh uniform items ready to issue to guards
                      </p>
                    </div>
                  </>
                )}
                {detailModal === 'LEDGER_PROTOCOL' && (
                  <>
                    <span className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                      <ShieldCheck className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Strict ACID Ledger & Cash Protocol
                      </h3>
                      <p className="text-xs text-slate-500">
                        Zero stock leakage rules & cash settlement policy
                      </p>
                    </div>
                  </>
                )}
              </div>

              <button
                onClick={() => setDetailModal(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body / Table */}
            <div className="p-6 overflow-y-auto max-h-[60vh]">
              {detailModal === 'MASTER_ITEMS' && (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Item Description</th>
                        <th className="py-2.5 px-3">Size Variant</th>
                        <th className="py-2.5 px-3 text-right">Base Price (INR)</th>
                        <th className="py-2.5 px-3 text-right">HO Stock Units</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {masterItemsList.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400">
                            No master inventory items found.
                          </td>
                        </tr>
                      ) : (
                        masterItemsList.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                              {item.item_name}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-medium text-slate-700">
                              <span className="px-2 py-0.5 bg-slate-100 rounded border border-slate-200">
                                {item.size}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                              ₹{parseFloat(item.unit_price).toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">
                              {item.quantity_available} units
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {item.quantity_available === 0 ? (
                                <span className="px-2 py-0.5 text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 rounded-full">
                                  Out of Stock
                                </span>
                              ) : item.quantity_available <= (item.min_stock_threshold || 10) ? (
                                <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 rounded-full">
                                  Low Stock
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
                                  In Stock
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {detailModal === 'IN_TRANSIT' && (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Challan No</th>
                        <th className="py-2.5 px-3">Destination Branch</th>
                        <th className="py-2.5 px-3">Courier / Docket</th>
                        <th className="py-2.5 px-3 text-right">Value (INR)</th>
                        <th className="py-2.5 px-3">Dispatched At</th>
                        <th className="py-2.5 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {inTransitList.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400">
                            No shipments currently in-transit.
                          </td>
                        </tr>
                      ) : (
                        inTransitList.map((d) => {
                          const hoursElapsed = Math.floor(
                            (new Date() - new Date(d.dispatched_at)) / (1000 * 60 * 60)
                          );
                          const waMessage = `*Balaji Group - Uniform Dispatch Notice*\n\nChallan *${d.challan_no}* sent to *${d.branch?.name}* is IN_TRANSIT.\nValue: ₹${parseFloat(d.total_value).toFixed(2)}\nPlease verify and receive.`;
                          const targetPhone = d.branch?.coordinator_phone || d.branch?.phone || '';
                          const waUrl = getWhatsAppUrl(targetPhone, waMessage);

                          return (
                            <tr key={d.id} className="hover:bg-slate-50/60">
                              <td className="py-2.5 px-3 font-mono font-bold text-blue-900">
                                {d.challan_no}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-slate-800">
                                {d.branch?.name} ({d.branch?.city})
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">
                                {d.courier_name ? (
                                  <span className="font-medium text-slate-700">
                                    {d.courier_name} {d.courier_tracking_no && `(${d.courier_tracking_no})`}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 italic">Self Handover</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                                ₹{parseFloat(d.total_value).toFixed(2)}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 font-mono">
                                {formatDateTime(d.dispatched_at)}
                                {hoursElapsed >= 24 && (
                                  <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 bg-amber-100 rounded">
                                    {hoursElapsed}h
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold transition"
                                >
                                  WhatsApp
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {detailModal === 'CASH_PAYABLE' && (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Branch Name</th>
                        <th className="py-2.5 px-3">City / State</th>
                        <th className="py-2.5 px-3">Manager / Coordinator</th>
                        <th className="py-2.5 px-3 text-right">Pending Cash (INR)</th>
                        <th className="py-2.5 px-3 text-right">Settled Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {branchLedgersList.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400">
                            No branch ledger records found.
                          </td>
                        </tr>
                      ) : (
                        branchLedgersList.map((b) => (
                          <tr key={b.branch_id || b.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                              {b.branch_name || b.name}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">
                              {b.city || '—'}, {b.state || 'MP'}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">
                              <p className="font-medium">{b.office_coordinator_name || b.manager_name || 'N/A'}</p>
                              <p className="text-[10px] text-slate-400 font-mono">{b.coordinator_phone || b.phone || ''}</p>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">
                              ₹{parseFloat(b.pending_cash_balance || 0).toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-600">
                              ₹{parseFloat(b.total_settled_amount || 0).toFixed(2)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {detailModal === 'PENDING_FOC' && (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Guard Ticket</th>
                        <th className="py-2.5 px-3">Guard Name</th>
                        <th className="py-2.5 px-3">Branch</th>
                        <th className="py-2.5 px-3">Justification Reason</th>
                        <th className="py-2.5 px-3 text-right">Value (INR)</th>
                        <th className="py-2.5 px-3">Requested At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pendingFocList.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-1 opacity-70" />
                            <p className="font-semibold text-slate-700">No Pending FOC Requests</p>
                            <p className="text-[11px] text-slate-400">All guard Free-of-Cost uniform requests are reviewed.</p>
                          </td>
                        </tr>
                      ) : (
                        pendingFocList.map((foc) => (
                          <tr key={foc.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 font-mono font-bold text-purple-900">
                              {foc.guard_issue?.guard_ticket_no || '—'}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                              {foc.guard_issue?.guard_name || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">
                              {foc.branch?.name || `Branch #${foc.branch_id}`}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 italic">
                              "{foc.reason}"
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                              ₹{parseFloat(foc.guard_issue?.total_amount || 0).toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-500 font-mono">
                              {formatDateTime(foc.requested_at)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {detailModal === 'BRANCH_STOCK' && (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Item Description</th>
                        <th className="py-2.5 px-3">Size</th>
                        <th className="py-2.5 px-3 text-right">Unit Price (INR)</th>
                        <th className="py-2.5 px-3 text-right">Fresh Available</th>
                        <th className="py-2.5 px-3 text-right">Returned / Used</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {branchStockList.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400">
                            No stock recorded in branch inventory.
                          </td>
                        </tr>
                      ) : (
                        branchStockList.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                              {item.master_item?.item_name || `Item #${item.master_item_id}`}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-semibold text-slate-700">
                              {item.master_item?.size || 'Free'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                              ₹{parseFloat(item.master_item?.unit_price || 0).toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                              {item.quantity_available} units
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-500">
                              {item.returned_used_quantity || 0} units
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {detailModal === 'LEDGER_PROTOCOL' && (
                <div className="space-y-4 text-xs text-slate-700">
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <h4 className="font-bold text-emerald-900 text-sm mb-1">
                      Strict ACID Transaction & Cash Protection Protocol
                    </h4>
                    <p className="text-emerald-800 leading-relaxed">
                      All guard uniform issuance, cash collections, and stock transfer dispatches run under strict database transactions. Cash balances are incremented atomically upon guard uniform issuance.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <p className="font-bold text-slate-900 mb-1">1. Cash Zeroing Privilege</p>
                      <p className="text-slate-500">Only Head Office Super Admin accounts have permission to settle and zero-out branch cash balances.</p>
                    </div>
                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <p className="font-bold text-slate-900 mb-1">2. Zero Stock Leakage</p>
                      <p className="text-slate-500">Uniforms cannot be issued if quantity is unavailable in branch inventory. FOC stock is held until HO approval.</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-slate-200 flex items-center justify-between bg-slate-50">
              <span className="text-xs text-slate-400">
                Balaji Security ERP Live Overview
              </span>
              <div className="flex items-center gap-2">
                {detailModal === 'MASTER_ITEMS' && (
                  <Link
                    to="/master-inventory"
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
                  >
                    Open Master Inventory →
                  </Link>
                )}
                {detailModal === 'IN_TRANSIT' && (
                  <Link
                    to="/dispatches"
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
                  >
                    Open Dispatches & Challans →
                  </Link>
                )}
                {detailModal === 'CASH_PAYABLE' && (
                  <Link
                    to="/ledger"
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
                  >
                    Open Branch Cash Ledger →
                  </Link>
                )}
                {detailModal === 'PENDING_FOC' && (
                  <Link
                    to="/foc-approvals"
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
                  >
                    Open FOC Approvals →
                  </Link>
                )}
                {detailModal === 'BRANCH_STOCK' && (
                  <Link
                    to="/guard-issues"
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
                  >
                    Issue Uniforms →
                  </Link>
                )}
                <button
                  onClick={() => setDetailModal(null)}
                  className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
                >
                  Close
                </button>
              </div>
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
