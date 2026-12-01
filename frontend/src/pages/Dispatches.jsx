import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Send,
  Plus,
  Printer,
  CheckCircle,
  AlertTriangle,
  Search,
  Filter,
  Check,
  Building,
  CheckSquare,
  Square,
  Tag,
  X,
  Layers,
  Boxes,
  Loader2,
  Truck,
  Edit2,
  Clock,
  FileText,
  Ban,
  Edit3,
  RotateCcw,
  Info,
} from 'lucide-react';
import api from '../api/axios';
import StatusBadge from '../components/common/StatusBadge';
import PrintableChallan from '../components/common/PrintableChallan';
import StateBranchSelector from '../components/common/StateBranchSelector';
import { formatDate } from '../utils/date';

const CATEGORIES = ['ALL', 'Shirt', 'Pant', 'Shoes', 'Accessories'];
const COURIER_SUGGESTIONS = ['DTDC', 'BlueDart', 'Maruti Courier', 'Transport/Bus', 'By Hand'];
const CANCEL_REASONS = ['Wrong Branch', 'Wrong Size / Items', 'Requirement Dropped', 'Duplicate Challan'];

export default function Dispatches() {
  const { user, isHOAdmin, isBranchManager } = useAuth();
  const [dispatches, setDispatches] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Tab Filter
  const [statusTab, setStatusTab] = useState('ALL');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [showDocketModal, setShowDocketModal] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [selectedDispatch, setSelectedDispatch] = useState(null);
  const [printableDispatch, setPrintableDispatch] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Edit Challan Modal State
  const [editingDispatch, setEditingDispatch] = useState(null);
  const [editRemarks, setEditRemarks] = useState('');
  const [editCourierName, setEditCourierName] = useState('');
  const [editDocketNo, setEditDocketNo] = useState('');
  const [editDispatchDate, setEditDispatchDate] = useState('');

  // Cancel Challan Modal State
  const [cancelDispatchObj, setCancelDispatchObj] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelError, setCancelError] = useState('');

  // Update Docket / Transport Modal State
  const [docketDispatch, setDocketDispatch] = useState(null);
  const [docketCourierName, setDocketCourierName] = useState('');
  const [docketNo, setDocketNo] = useState('');
  const [docketDate, setDocketDate] = useState('');
  const [docketSubmitting, setDocketSubmitting] = useState(false);
  const [docketError, setDocketError] = useState('');

  // Multi-Select Dispatch State
  const [targetBranchId, setTargetBranchId] = useState('');
  const [effectiveItems, setEffectiveItems] = useState([]);
  const [loadingEffective, setLoadingEffective] = useState(false);
  const [itemSelections, setItemSelections] = useState({}); // { [master_item_id]: { selected: bool, qty: number, unit_price: number } }
  const [itemSearch, setItemSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('ALL');

  // Receive dispatch verification state
  const [receiveItems, setReceiveItems] = useState([]);
  const [discrepancyNote, setDiscrepancyNote] = useState('');

  useEffect(() => {
    fetchDispatches();
    if (isHOAdmin) {
      loadBranches();
    }
  }, []);

  const fetchDispatches = async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/dispatches/');
      setDispatches(res.data);
    } catch (err) {
      setError('Failed to fetch dispatches.');
    } finally {
      setLoading(false);
    }
  };

  const loadBranches = async () => {
    try {
      const res = await api.get('/api/branches/');
      setBranches(res.data);
      if (res.data.length > 0) {
        const firstBranchId = res.data[0].id.toString();
        setTargetBranchId(firstBranchId);
        fetchEffectivePricing(firstBranchId);
      }
    } catch (err) {
      console.error('Failed to load branches', err);
    }
  };

  const fetchEffectivePricing = async (branchId) => {
    if (!branchId) return;
    try {
      setLoadingEffective(true);
      const res = await api.get(`/api/pricing/effective/${branchId}`);
      setEffectiveItems(res.data);

      // Initialize selections map with resolved effective prices
      const map = {};
      res.data.forEach((item) => {
        map[item.master_item_id] = {
          selected: false,
          qty: 1,
          unit_price: parseFloat(item.effective_price),
        };
      });
      setItemSelections(map);
    } catch (err) {
      setError('Failed to fetch effective item pricing for selected branch.');
    } finally {
      setLoadingEffective(false);
    }
  };

  const handleBranchChange = (branchId) => {
    setTargetBranchId(branchId);
    fetchEffectivePricing(branchId);
  };

  const toggleItemSelection = (masterItemId, maxStock) => {
    if (maxStock <= 0) return;
    setItemSelections((prev) => {
      const current = prev[masterItemId] || { selected: false, qty: 1, unit_price: 0 };
      return {
        ...prev,
        [masterItemId]: {
          ...current,
          selected: !current.selected,
          qty: current.selected ? current.qty : Math.min(Math.max(current.qty, 1), maxStock),
        },
      };
    });
  };

  const handleQtyChange = (masterItemId, qtyVal, maxStock) => {
    const parsedQty = parseInt(qtyVal, 10);
    const validQty = isNaN(parsedQty) ? 0 : Math.min(Math.max(parsedQty, 0), maxStock);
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

  const handleCustomPriceChange = (masterItemId, priceVal) => {
    setItemSelections((prev) => {
      const current = prev[masterItemId] || { selected: false, qty: 1, unit_price: 0 };
      return {
        ...prev,
        [masterItemId]: {
          ...current,
          unit_price: parseFloat(priceVal) || 0,
        },
      };
    });
  };

  const filteredItems = effectiveItems.filter((item) => {
    // Category match
    if (activeCategory === 'Shirt' && !item.item_name.toLowerCase().includes('shirt')) return false;
    if (activeCategory === 'Pant' && !item.item_name.toLowerCase().includes('pant')) return false;
    if (activeCategory === 'Shoes' && !item.item_name.toLowerCase().includes('shoe')) return false;
    if (activeCategory === 'Accessories') {
      const isAccessory = ['cap', 'belt', 'lanyard', 'whistle'].some((k) =>
        item.item_name.toLowerCase().includes(k)
      );
      if (!isAccessory) return false;
    }

    // Search query match
    if (itemSearch.trim()) {
      const q = itemSearch.toLowerCase();
      const matchName = item.item_name.toLowerCase().includes(q);
      const matchSize = item.size.toLowerCase().includes(q);
      return matchName || matchSize;
    }

    return true;
  });

  const handleSelectAllVisible = () => {
    const allSelected = filteredItems
      .filter((it) => it.quantity_available > 0)
      .every((it) => itemSelections[it.master_item_id]?.selected);

    setItemSelections((prev) => {
      const next = { ...prev };
      filteredItems.forEach((it) => {
        if (it.quantity_available > 0) {
          next[it.master_item_id] = {
            ...next[it.master_item_id],
            selected: !allSelected,
            qty: next[it.master_item_id]?.qty > 0 ? next[it.master_item_id].qty : 1,
          };
        }
      });
      return next;
    });
  };

  // Calculations for live summary bar
  let selectedCount = 0;
  let totalUnits = 0;
  let grandTotalValue = 0;

  Object.entries(itemSelections).forEach(([id, sel]) => {
    if (sel.selected && sel.qty > 0) {
      selectedCount += 1;
      totalUnits += sel.qty;
      grandTotalValue += sel.qty * sel.unit_price;
    }
  });

  const openCreateModal = () => {
    setEditingDispatch(null);
    setEditRemarks('');
    setEditCourierName('');
    setEditDocketNo('');
    setEditDispatchDate('');
    setModalError('');
    if (branches.length > 0) {
      const firstBranchId = branches[0].id.toString();
      setTargetBranchId(firstBranchId);
      fetchEffectivePricing(firstBranchId);
    }
    setShowCreateModal(true);
  };

  const openEditModal = async (dispatch) => {
    setEditingDispatch(dispatch);
    setTargetBranchId(dispatch.branch_id.toString());
    setEditRemarks(dispatch.edit_remarks || '');
    setEditCourierName(dispatch.courier_name || '');
    setEditDocketNo(dispatch.docket_no || dispatch.courier_tracking_no || '');
    if (dispatch.dispatch_date) {
      try {
        setEditDispatchDate(new Date(dispatch.dispatch_date).toISOString().slice(0, 16));
      } catch {
        setEditDispatchDate('');
      }
    } else {
      setEditDispatchDate('');
    }
    setModalError('');
    setShowCreateModal(true);

    try {
      setLoadingEffective(true);
      const res = await api.get(`/api/pricing/effective/${dispatch.branch_id}`);
      setEffectiveItems(res.data);

      const map = {};
      res.data.forEach((item) => {
        const existing = dispatch.items?.find((di) => di.master_item_id === item.master_item_id);
        if (existing) {
          map[item.master_item_id] = {
            selected: true,
            qty: existing.qty_sent,
            unit_price: parseFloat(existing.unit_price),
          };
        } else {
          map[item.master_item_id] = {
            selected: false,
            qty: 1,
            unit_price: parseFloat(item.effective_price),
          };
        }
      });
      setItemSelections(map);
    } catch (err) {
      setError('Failed to load item rates for editing challan.');
    } finally {
      setLoadingEffective(false);
    }
  };

  const openCancelModal = (dispatch) => {
    setCancelDispatchObj(dispatch);
    setCancelReason('');
    setCancelError('');
    setShowCancelModal(true);
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelReason.trim() || cancelReason.trim().length < 5) {
      setCancelError('Please enter a cancellation reason (minimum 5 characters).');
      return;
    }

    setCancelSubmitting(true);
    setCancelError('');
    try {
      const res = await api.post(`/api/dispatches/${cancelDispatchObj.id}/cancel`, {
        cancel_reason: cancelReason.trim(),
      });
      setSuccess(`Challan ${res.data.challan_no} has been cancelled and HO stock restored.`);
      setShowCancelModal(false);
      fetchDispatches();
    } catch (err) {
      const msg = err.response?.data?.detail || 'Failed to cancel dispatch.';
      setCancelError(msg);
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleCreateDispatch = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setModalError('');

    const itemsToSend = [];
    Object.entries(itemSelections).forEach(([id, sel]) => {
      if (sel.selected && sel.qty > 0) {
        itemsToSend.push({
          master_item_id: parseInt(id, 10),
          qty_sent: sel.qty,
          unit_price: sel.unit_price,
        });
      }
    });

    if (itemsToSend.length === 0) {
      setModalError('Please select at least one uniform item with quantity > 0.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingDispatch) {
        // Edit existing dispatch
        const res = await api.put(`/api/dispatches/${editingDispatch.id}`, {
          branch_id: parseInt(targetBranchId, 10),
          courier_name: editCourierName.trim() || null,
          docket_no: editDocketNo.trim() || null,
          dispatch_date: editDispatchDate ? new Date(editDispatchDate).toISOString() : null,
          edit_remarks: editRemarks.trim() || null,
          items: itemsToSend,
        });
        setSuccess(`Challan ${res.data.challan_no} updated successfully! Stock reconciled.`);
        setShowCreateModal(false);
        setEditingDispatch(null);
        fetchDispatches();
      } else {
        // Step 1: Generate Challan (No courier/docket required)
        const res = await api.post('/api/dispatches/', {
          branch_id: parseInt(targetBranchId, 10),
          items: itemsToSend,
        });
        setSuccess(`Challan ${res.data.challan_no} generated successfully! Status: Ready to Dispatch.`);
        setShowCreateModal(false);
        setModalError('');
        fetchDispatches();
        setPrintableDispatch(res.data);
      }
    } catch (err) {
      const msg = err.response?.data?.detail || 'Failed to process dispatch.';
      setModalError(msg);
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step 2: Open and submit Docket / Transport Modal
  const openDocketModal = (dispatch) => {
    setDocketDispatch(dispatch);
    setDocketCourierName(dispatch.courier_name || '');
    setDocketNo(dispatch.docket_no || dispatch.courier_tracking_no || '');
    if (dispatch.dispatch_date) {
      try {
        setDocketDate(new Date(dispatch.dispatch_date).toISOString().slice(0, 16));
      } catch (e) {
        setDocketDate(new Date().toISOString().slice(0, 16));
      }
    } else {
      setDocketDate(new Date().toISOString().slice(0, 16));
    }
    setDocketError('');
    setShowDocketModal(true);
  };

  const handleSaveDocket = async (e) => {
    e.preventDefault();
    setDocketError('');

    if (!docketCourierName.trim()) {
      setDocketError('Please specify Courier / Transport name.');
      return;
    }

    if (docketCourierName.trim().toLowerCase() !== 'by hand' && !docketNo.trim()) {
      setDocketError('Docket / LR / Tracking No. is mandatory for courier or transport shipments.');
      return;
    }

    setDocketSubmitting(true);
    try {
      const payload = {
        courier_name: docketCourierName.trim(),
        docket_no: docketNo.trim() || null,
        dispatch_date: docketDate ? new Date(docketDate).toISOString() : new Date().toISOString(),
      };
      const res = await api.patch(`/api/dispatches/${docketDispatch.id}/mark-dispatched`, payload);
      setSuccess(`Challan ${res.data.challan_no} marked IN TRANSIT via ${res.data.courier_name}.`);
      setShowDocketModal(false);
      fetchDispatches();
    } catch (err) {
      const msg = err.response?.data?.detail || 'Failed to update docket details.';
      setDocketError(msg);
    } finally {
      setDocketSubmitting(false);
    }
  };

  const openReceiveModal = (dispatch) => {
    setSelectedDispatch(dispatch);
    setReceiveItems(
      dispatch.items.map((it) => ({
        master_item_id: it.master_item_id,
        item_name: it.master_item?.item_name,
        size: it.master_item?.size,
        qty_sent: it.qty_sent,
        qty_received: it.qty_sent,
      }))
    );
    setDiscrepancyNote('');
    setShowReceiveModal(true);
  };

  const handleReceiveQtyChange = (masterItemId, val) => {
    setReceiveItems((prev) =>
      prev.map((item) =>
        item.master_item_id === masterItemId
          ? { ...item, qty_received: Math.max(0, parseInt(val, 10) || 0) }
          : item
      )
    );
  };

  const handleConfirmReceive = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const hasShortage = receiveItems.some((it) => it.qty_received < it.qty_sent);
    if (hasShortage && !discrepancyNote.trim()) {
      setError('Mandatory Discrepancy Note required when received quantity is less than sent quantity.');
      return;
    }

    try {
      const payload = {
        items: receiveItems.map((it) => ({
          master_item_id: it.master_item_id,
          qty_received: it.qty_received,
        })),
        discrepancy_note: discrepancyNote.trim() || null,
      };

      const res = await api.post(`/api/dispatches/${selectedDispatch.id}/receive`, payload);
      setSuccess(`Stock received for Challan ${res.data.challan_no}. Branch stock updated!`);
      setShowReceiveModal(false);
      fetchDispatches();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to receive dispatch stock.');
    }
  };

  const selectedBranchObj = branches.find((b) => b.id?.toString() === targetBranchId);

  const displayedDispatches = dispatches.filter((d) => {
    if (statusTab === 'ALL') return true;
    if (statusTab === 'RECEIVED') return d.status === 'RECEIVED' || d.status === 'DISCREPANCY';
    return d.status === statusTab;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Uniform Dispatches & Challans
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              HO & Branches
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Track end-to-end stock transfers from Head Office to operating branches with printable GST challans.
          </p>
        </div>

        {isHOAdmin && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create New Dispatch
          </button>
        )}
      </div>

      {/* Alert Notices */}
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2 text-xs text-emerald-700">
          <CheckCircle className="w-4 h-4 shrink-0" />
          {success}
        </div>
      )}

      {/* Dispatches Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Table Header & Status Filter Tabs */}
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Dispatch Challans Log
            </h2>
            <p className="text-[11px] text-slate-500">
              {dispatches.length} Total Shipments • Showing {displayedDispatches.length} in view
            </p>
          </div>

          {/* Pill Tabs with Live Counts */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'ALL', label: 'All', count: dispatches.length },
              { id: 'READY_TO_DISPATCH', label: 'Ready to Dispatch', count: dispatches.filter(d => d.status === 'READY_TO_DISPATCH').length },
              { id: 'IN_TRANSIT', label: 'In Transit', count: dispatches.filter(d => d.status === 'IN_TRANSIT').length },
              { id: 'RECEIVED', label: 'Received', count: dispatches.filter(d => d.status === 'RECEIVED' || d.status === 'DISCREPANCY').length },
              { id: 'CANCELLED', label: 'Cancelled', count: dispatches.filter(d => d.status === 'CANCELLED').length },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg border transition cursor-pointer flex items-center gap-1.5 font-medium ${
                  statusTab === tab.id
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs font-bold'
                    : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                    statusTab === tab.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100/70 text-slate-600 font-semibold border-b border-slate-200">
                <th className="py-2.5 px-4">Challan No</th>
                <th className="py-2.5 px-4">Destination Branch</th>
                <th className="py-2.5 px-4">Transport / Docket</th>
                <th className="py-2.5 px-4 text-right">Total Value</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Dispatched On</th>
                <th className="py-2.5 px-4">Received On</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Loading Dispatches...
                  </td>
                </tr>
              ) : displayedDispatches.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No dispatches found in this view.
                  </td>
                </tr>
              ) : (
                displayedDispatches.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3 px-4">
                      <div className={`font-mono font-bold ${d.status === 'CANCELLED' ? 'text-red-700 line-through' : 'text-blue-900'}`}>
                        {d.challan_no}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        ID #{d.id} • {d.items?.length || 0} items
                      </div>
                      {d.edit_remarks && (
                        <div className="mt-1 text-[10px] text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 font-sans inline-block" title={d.edit_remarks}>
                          📝 {d.edit_remarks}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      <div>{d.branch?.name || `Branch #${d.branch_id}`}</div>
                      <div className="text-[10px] text-slate-400">{d.branch?.city || 'HQ'}</div>
                    </td>
                    <td className="py-3 px-4">
                      {d.status === 'CANCELLED' ? (
                        <div className="p-1.5 bg-red-50/70 border border-red-200 rounded text-red-800 text-[11px] max-w-xs">
                          <div className="font-semibold flex items-center gap-1 text-red-900">
                            <Ban className="w-3 h-3 text-red-600 shrink-0" />
                            <span>Reason: {d.cancel_reason || 'N/A'}</span>
                          </div>
                          <div className="text-[10px] text-red-600 mt-0.5 font-mono">
                            Cancelled by {d.cancelled_by_name || `Admin #${d.cancelled_by || 'HO'}`} on {formatDate(d.cancelled_at)}
                          </div>
                        </div>
                      ) : d.status === 'READY_TO_DISPATCH' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          <Clock className="w-3 h-3 text-amber-600" />
                          Pending Dispatch
                        </span>
                      ) : d.courier_name ? (
                        <div className="space-y-0.5">
                          <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span>{d.courier_name}</span>
                          </div>
                          {(d.docket_no || d.courier_tracking_no) && (
                            <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1">
                              <span>Docket:</span>
                              <span className="font-bold text-slate-700 bg-slate-100 px-1 py-0.2 rounded border border-slate-200">
                                {d.docket_no || d.courier_tracking_no}
                              </span>
                            </div>
                          )}
                          {d.dispatch_date && (
                            <div className="text-[10px] text-slate-400 font-mono">
                              Handover: {formatDate(d.dispatch_date)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 font-mono text-[11px]">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                      ₹{parseFloat(d.total_value).toFixed(2)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="py-3 px-4 text-slate-500 font-mono">
                      {formatDate(d.dispatch_date || d.dispatched_at)}
                    </td>
                    <td className="py-3 px-4 text-slate-500 font-mono">
                      {d.received_at ? formatDate(d.received_at) : '-'}
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      {/* Challan Print Button */}
                      <button
                        onClick={() => setPrintableDispatch(d)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded font-medium transition cursor-pointer"
                        title="Print Challan"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Challan
                      </button>

                      {/* Edit & Cancel Buttons (HO_ADMIN only on READY_TO_DISPATCH and IN_TRANSIT) */}
                      {isHOAdmin && (d.status === 'READY_TO_DISPATCH' || d.status === 'IN_TRANSIT') && (
                        <>
                          <button
                            onClick={() => openEditModal(d)}
                            className="inline-flex items-center gap-1 p-1.5 text-blue-700 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200 transition cursor-pointer"
                            title="Edit Challan Items & Quantities"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openCancelModal(d)}
                            className="inline-flex items-center gap-1 p-1.5 text-red-700 bg-red-50 hover:bg-red-100 rounded border border-red-200 transition cursor-pointer"
                            title="Cancel Challan & Restore Stock"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}

                      {/* Step 2 Trigger: On READY_TO_DISPATCH row */}
                      {d.status === 'READY_TO_DISPATCH' && (
                        <>
                          {isHOAdmin && (
                            <button
                              onClick={() => openDocketModal(d)}
                              className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-md font-bold shadow-xs transition cursor-pointer"
                              title="Update Courier / Docket & Mark In-Transit"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              Update Dispatch / Docket
                            </button>
                          )}
                          {isBranchManager && (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-medium px-2 py-1 bg-slate-100 rounded border border-slate-200 cursor-not-allowed"
                              title="Stock is currently being packed at Head Office and not yet handed over to courier."
                            >
                              <Clock className="w-3 h-3 text-slate-400" />
                              Packing at HO
                            </span>
                          )}
                        </>
                      )}

                      {/* On IN_TRANSIT row */}
                      {d.status === 'IN_TRANSIT' && (
                        <>
                          {isHOAdmin && (
                            <button
                              onClick={() => openDocketModal(d)}
                              className="inline-flex items-center gap-1 p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded border border-slate-200 transition cursor-pointer"
                              title="Edit Courier / Docket Details"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isBranchManager && (
                            <button
                              onClick={() => openReceiveModal(d)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-medium transition cursor-pointer"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              Receive Stock
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* UPGRADED MULTI-SELECT DISPATCH & EDIT MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:px-6 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-lg ${editingDispatch ? 'bg-amber-600' : 'bg-blue-600'} text-white flex items-center justify-center font-bold`}>
                  {editingDispatch ? <Edit3 className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 leading-tight">
                    {editingDispatch
                      ? `Edit Dispatch Challan (${editingDispatch.challan_no})`
                      : 'Generate Stock Dispatch Challan (Step 1)'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {editingDispatch
                      ? 'Modify items, quantities, rates, branch or transport details. HO stock is automatically reconciled.'
                      : 'Select items & quantities to deduct from HO inventory and generate Challan. Courier & tracking are added in Step 2.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setEditingDispatch(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* In-Modal Error Alert */}
            {modalError && (
              <div className="mx-4 sm:mx-6 mt-3 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-semibold flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{modalError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setModalError('')}
                  className="text-red-500 hover:text-red-700 text-xs font-bold px-1"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Destination Branch Picker */}
            <div className="p-4 sm:px-6 border-b border-slate-100 bg-white">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex-1 min-w-[280px] max-w-xl">
                  <StateBranchSelector
                    branches={branches}
                    selectedBranchId={targetBranchId}
                    onBranchChange={(bId) => handleBranchChange(bId)}
                    requiredBranch={true}
                    compact={true}
                    stateLabel="Destination State"
                    branchLabel="Destination Branch"
                  />
                </div>

                <span className="text-[11px] text-slate-400 italic pb-1.5">
                  *Prices automatically resolved using State/Branch Rate Cards
                </span>
              </div>
            </div>

            {/* If editing, show transport details and remarks */}
            {editingDispatch && (
              <div className="p-4 sm:px-6 border-b border-slate-100 bg-blue-50/40 space-y-3">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700 whitespace-nowrap">📦 Courier / Transport:</span>
                    <input
                      type="text"
                      value={editCourierName}
                      onChange={(e) => setEditCourierName(e.target.value)}
                      placeholder="e.g. DTDC, BlueDart, By Hand"
                      className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs w-44 outline-hidden focus:ring-1 focus:ring-blue-600"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700 whitespace-nowrap">Docket No:</span>
                    <input
                      type="text"
                      value={editDocketNo}
                      onChange={(e) => setEditDocketNo(e.target.value)}
                      placeholder="e.g. DT12345678"
                      className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs font-mono w-36 outline-hidden focus:ring-1 focus:ring-blue-600"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700 whitespace-nowrap">Dispatch Date:</span>
                    <input
                      type="datetime-local"
                      value={editDispatchDate}
                      onChange={(e) => setEditDispatchDate(e.target.value)}
                      className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs font-mono outline-hidden focus:ring-1 focus:ring-blue-600"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">
                    Edit Remarks / Reason for changes:
                  </label>
                  <input
                    type="text"
                    value={editRemarks}
                    onChange={(e) => setEditRemarks(e.target.value)}
                    placeholder="e.g. Corrected uniform size 40 to 42, added 2 extra belts per site coordinator"
                    className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-hidden focus:ring-1 focus:ring-blue-600"
                  />
                </div>
              </div>
            )}

            {/* Category Tabs & Search Bar */}
            <div className="px-4 sm:px-6 py-2.5 bg-slate-50/50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              {/* Category Chips */}
              <div className="flex items-center gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                      activeCategory === cat
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Search input */}
              <div className="relative w-48 sm:w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter items or sizes..."
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1 text-xs bg-white border border-slate-200 rounded-lg focus:ring-1 focus:ring-blue-600 outline-hidden"
                />
              </div>
            </div>

            {/* Checklist Table */}
            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100/80 text-slate-600 font-semibold sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 w-10 text-center">
                      <button
                        type="button"
                        onClick={handleSelectAllVisible}
                        className="p-1 hover:bg-slate-200 rounded transition cursor-pointer text-slate-600"
                        title="Select All Visible"
                      >
                        <CheckSquare className="w-4 h-4" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3">Uniform Item & Size</th>
                    <th className="py-2.5 px-3 text-center">HO Stock Available</th>
                    <th className="py-2.5 px-3 text-right w-44">Unit Price (₹)</th>
                    <th className="py-2.5 px-3 text-right w-32">Dispatch Qty</th>
                    <th className="py-2.5 px-4 text-right w-36">Line Total (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingEffective ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        Resolving dynamic branch rate card...
                      </td>
                    </tr>
                  ) : filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        No items matched your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const sel = itemSelections[item.master_item_id] || {
                        selected: false,
                        qty: 0,
                        unit_price: parseFloat(item.effective_price),
                      };
                      // If editing, add back whatever is already allocated to this challan
                      const currentlyInChallan = editingDispatch?.items?.find(
                        (di) => di.master_item_id === item.master_item_id
                      )?.qty_sent || 0;
                      const realStockAvailable = item.quantity_available + currentlyInChallan;
                      const isOutOfStock = realStockAvailable <= 0;
                      const lineTotal = sel.selected ? sel.qty * sel.unit_price : 0;

                      return (
                        <tr
                          key={item.master_item_id}
                          className={`transition ${
                            sel.selected
                              ? 'bg-blue-50/50 hover:bg-blue-50'
                              : isOutOfStock
                              ? 'opacity-40 bg-slate-50'
                              : 'hover:bg-slate-50/60'
                          }`}
                        >
                          {/* Checkbox */}
                          <td className="py-2.5 px-4 text-center">
                            <input
                              type="checkbox"
                              disabled={isOutOfStock}
                              checked={sel.selected}
                              onChange={() =>
                                toggleItemSelection(item.master_item_id, realStockAvailable)
                              }
                              className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed"
                            />
                          </td>

                          {/* Item & Size */}
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              <span className="font-bold">{item.item_name}</span>
                              <span className="px-1.5 py-0.5 rounded font-mono font-medium text-[10px] bg-slate-100 text-slate-700 border border-slate-200">
                                {item.size}
                              </span>
                            </div>
                          </td>

                          {/* HO Available Stock */}
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold ${
                                realStockAvailable <= 5
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {realStockAvailable} units
                              {currentlyInChallan > 0 && (
                                <span className="text-[10px] text-blue-600 block sm:inline sm:ml-1 font-sans">
                                  ({currentlyInChallan} in challan)
                                </span>
                              )}
                            </span>
                          </td>

                          {/* Unit Price (Editable + Source Pill) */}
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Price Source Pill */}
                              {item.price_source === 'BRANCH_RATE' && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                                  Branch Rate
                                </span>
                              )}
                              {item.price_source === 'STATE_RATE' && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                                  State Rate
                                </span>
                              )}
                              {item.price_source === 'MASTER_RATE' && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                                  Base
                                </span>
                              )}

                              <div className="relative w-24">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-[11px]">
                                  ₹
                                </span>
                                <input
                                  type="number"
                                  step="0.01"
                                  disabled={!sel.selected}
                                  value={sel.unit_price}
                                  onChange={(e) =>
                                    handleCustomPriceChange(item.master_item_id, e.target.value)
                                  }
                                  className="w-full pl-5 pr-1.5 py-1 text-right font-mono font-semibold text-slate-900 border border-slate-200 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-400 text-xs focus:ring-1 focus:ring-blue-600 outline-hidden"
                                />
                              </div>
                            </div>
                          </td>

                          {/* Qty Input */}
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min="1"
                              max={realStockAvailable}
                              disabled={!sel.selected || isOutOfStock}
                              value={sel.selected ? sel.qty : ''}
                              placeholder={isOutOfStock ? '0' : '1'}
                              onChange={(e) =>
                                handleQtyChange(
                                  item.master_item_id,
                                  e.target.value,
                                  realStockAvailable
                                )
                              }
                              className="w-20 px-2 py-1 text-right font-mono font-bold text-slate-900 border border-slate-200 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-400 text-xs focus:ring-1 focus:ring-blue-600 outline-hidden"
                            />
                          </td>

                          {/* Line Total */}
                          <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">
                            {sel.selected && sel.qty > 0 ? (
                              <span className="text-blue-900">₹{lineTotal.toFixed(2)}</span>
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

            {/* STICKY BOTTOM SUMMARY BAR */}
            <div className="p-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-4 sm:gap-6 text-xs">
                <div>
                  <span className="text-[11px] text-slate-500 block">Selected Items</span>
                  <strong className="text-sm font-bold text-slate-900">
                    {selectedCount} <span className="font-normal text-xs text-slate-500">items</span>
                  </strong>
                </div>
                <div className="border-l border-slate-200 pl-4 sm:pl-6">
                  <span className="text-[11px] text-slate-500 block">Total Quantity</span>
                  <strong className="text-sm font-bold text-slate-900">
                    {totalUnits} <span className="font-normal text-xs text-slate-500">units</span>
                  </strong>
                </div>
                <div className="border-l border-slate-200 pl-4 sm:pl-6">
                  <span className="text-[11px] text-slate-500 block">Grand Total Dispatch Value</span>
                  <strong className="text-base font-bold text-emerald-700 font-mono">
                    ₹{grandTotalValue.toFixed(2)}
                  </strong>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditingDispatch(null);
                  }}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateDispatch}
                  disabled={selectedCount === 0 || totalUnits === 0 || isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-lg text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{editingDispatch ? 'Reconciling & Saving...' : 'Generating Challan...'}</span>
                    </>
                  ) : (
                    <>
                      {editingDispatch ? <Edit3 className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                      <span>{editingDispatch ? 'Save Changes & Reconcile Stock' : 'Generate Challan'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Receive Stock Modal (Branch Verification) */}
      {showReceiveModal && selectedDispatch && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xl rounded-xl shadow-2xl border border-slate-200 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-2 mb-1">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                Verify & Receive Shipment
              </h2>
            </div>
            <p className="text-xs text-slate-500 mb-4 font-mono">
              Challan: {selectedDispatch.challan_no}
            </p>

            <form onSubmit={handleConfirmReceive} className="space-y-4 text-xs">
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Item Description</th>
                      <th className="py-2.5 px-3 text-right">Qty Sent</th>
                      <th className="py-2.5 px-3 text-right w-28">Qty Received</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {receiveItems.map((item) => (
                      <tr key={item.master_item_id}>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {item.item_name} (Size: {item.size})
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600">
                          {item.qty_sent}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min="0"
                            max={item.qty_sent}
                            required
                            value={item.qty_received}
                            onChange={(e) =>
                              handleReceiveQtyChange(item.master_item_id, e.target.value)
                            }
                            className="w-20 p-1.5 border border-slate-300 rounded text-right font-mono font-bold"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Discrepancy Note (Mandatory if short received)
                </label>
                <textarea
                  rows={2}
                  placeholder="Explain damage, short count, or box seal breakage..."
                  value={discrepancyNote}
                  onChange={(e) => setDiscrepancyNote(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowReceiveModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-700 cursor-pointer shadow-xs"
                >
                  Confirm & Update Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPDATE DISPATCH & DOCKET MODAL (Step 2) */}
      {showDocketModal && docketDispatch && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
            {/* Header */}
            <div className="p-4 sm:px-6 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center font-bold">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Update Dispatch & Docket Details
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono">
                    Challan: <span className="font-bold text-blue-900">{docketDispatch.challan_no}</span> • {docketDispatch.branch?.name || `Branch #${docketDispatch.branch_id}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDocketModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* In-Modal Error Alert */}
            {docketError && (
              <div className="mx-4 sm:mx-6 mt-3 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-semibold flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{docketError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDocketError('')}
                  className="text-red-500 hover:text-red-700 text-xs font-bold px-1"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSaveDocket} className="p-4 sm:p-6 space-y-4 text-xs">
              {/* Courier / Transport Name with suggestions */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Courier / Transport Service <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. DTDC, BlueDart, Maruti Courier, By Hand"
                  value={docketCourierName}
                  onChange={(e) => setDocketCourierName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-1 focus:ring-blue-600 outline-hidden font-medium text-slate-900"
                />
                {/* Suggestions Chips */}
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="text-[11px] text-slate-400 mr-1">Quick Suggestions:</span>
                  {COURIER_SUGGESTIONS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setDocketCourierName(item)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                        docketCourierName === item
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              {/* Docket / LR / Tracking No */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Docket / LR / Tracking No. {docketCourierName.trim().toLowerCase() !== 'by hand' && <span className="text-red-500">*</span>}
                </label>
                <input
                  type="text"
                  placeholder="e.g. DT12345678, LR-908 (optional if 'By Hand')"
                  value={docketNo}
                  onChange={(e) => setDocketNo(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono font-semibold focus:ring-1 focus:ring-blue-600 outline-hidden text-slate-900"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Required for courier/transport shipments. Can be left blank only when delivered "By Hand".
                </p>
              </div>

              {/* Actual Handover / Dispatch Date */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Handover / Dispatch Date & Time <span className="text-red-500">*</span>
                </label>
                <input
                  type="datetime-local"
                  required
                  value={docketDate}
                  onChange={(e) => setDocketDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono focus:ring-1 focus:ring-blue-600 outline-hidden text-slate-900"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  The 24-hour branch overdue clock will calculate strictly from this handover timestamp.
                </p>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowDocketModal(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={docketSubmitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  {docketSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Details...</span>
                    </>
                  ) : (
                    <>
                      <Truck className="w-3.5 h-3.5" />
                      <span>{docketDispatch.status === 'IN_TRANSIT' ? 'Save Docket Details' : 'Confirm Dispatch & Set In-Transit'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CANCEL DISPATCH CONFIRMATION MODAL */}
      {showCancelModal && cancelDispatchObj && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
            {/* Header */}
            <div className="p-4 sm:px-6 border-b border-slate-200 flex items-center justify-between bg-red-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-red-600 text-white flex items-center justify-center font-bold">
                  <Ban className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Cancel Dispatch Challan
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono">
                    Challan: <span className="font-bold text-red-900">{cancelDispatchObj.challan_no}</span> • {cancelDispatchObj.branch?.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* In-Modal Error Alert */}
            {cancelError && (
              <div className="mx-4 sm:mx-6 mt-3 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-semibold flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{cancelError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelError('')}
                  className="text-red-500 hover:text-red-700 text-xs font-bold px-1"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleConfirmCancel} className="p-4 sm:p-6 space-y-4 text-xs">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />
                  Automatic HO Stock Restoration
                </p>
                <p className="text-[11px] text-amber-800">
                  Cancelling will immediately return all uniform items below back into Head Office inventory and clear any active overdue alerts.
                </p>
              </div>

              {/* Items to be restored list */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex justify-between">
                  <span>Items to be returned ({cancelDispatchObj.items?.length || 0})</span>
                  <span>Value: ₹{parseFloat(cancelDispatchObj.total_value).toFixed(2)}</span>
                </div>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 text-[11px]">
                  {cancelDispatchObj.items?.map((it) => (
                    <div key={it.id} className="p-2 flex items-center justify-between">
                      <span className="font-medium text-slate-800">
                        {it.master_item?.item_name || `Item #${it.master_item_id}`} ({it.master_item?.size || '-'})
                      </span>
                      <span className="font-bold font-mono text-emerald-700">
                        +{it.qty_sent} units
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mandatory Reason */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Cancellation Reason <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="Explain why this challan is being cancelled (minimum 5 characters)..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:ring-1 focus:ring-red-600 outline-hidden"
                />
                {/* Reason Quick Chips */}
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="text-[11px] text-slate-400 mr-1">Quick Reasons:</span>
                  {CANCEL_REASONS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setCancelReason(chip)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                        cancelReason === chip
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                      }`}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-semibold transition cursor-pointer"
                >
                  Keep Active
                </button>
                <button
                  type="submit"
                  disabled={cancelSubmitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  {cancelSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Cancelling...</span>
                    </>
                  ) : (
                    <>
                      <Ban className="w-3.5 h-3.5" />
                      <span>Confirm Cancellation & Restore Stock</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Challan Modal */}
      {printableDispatch && (
        <PrintableChallan
          dispatch={printableDispatch}
          onClose={() => setPrintableDispatch(null)}
        />
      )}
    </div>
  );
}
