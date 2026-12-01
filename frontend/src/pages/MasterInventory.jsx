import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Boxes,
  Plus,
  Edit,
  AlertCircle,
  Search,
  RefreshCw,
  Scissors,
  Building2,
  CheckCircle,
  X,
  Layers,
} from 'lucide-react';
import api from '../api/axios';

export default function MasterInventory() {
  const { isHOAdmin, isBranchManager, user } = useAuth();
  const [viewMode, setViewMode] = useState('HO_MASTER'); // 'HO_MASTER' | 'BRANCH_STOCK'
  const [items, setItems] = useState([]);
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState(
    isBranchManager && user?.branch_id ? String(user.branch_id) : '1'
  );
  const [branchStock, setBranchStock] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingBranchStock, setLoadingBranchStock] = useState(false);
  const [search, setSearch] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);

  // Split Size Modal State
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitItem, setSplitItem] = useState(null); // { item_name, branch_id, unassigned_qty }
  const [sizeAllocations, setSizeAllocations] = useState({});
  const [submittingSplit, setSubmittingSplit] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form states for Add Item
  const [formData, setFormData] = useState({
    item_name: 'Security Shirt Full',
    size: '40',
    unit_price: '450.00',
    quantity_available: 50,
    min_stock_threshold: 10,
  });

  const [restockQty, setRestockQty] = useState('');
  const [restockPrice, setRestockPrice] = useState('');

  useEffect(() => {
    fetchMasterInventory();
    fetchBranches();
  }, []);

  useEffect(() => {
    if (viewMode === 'BRANCH_STOCK' && selectedBranchId) {
      fetchBranchStock(selectedBranchId);
    }
  }, [viewMode, selectedBranchId]);

  const fetchBranches = async () => {
    try {
      const res = await api.get('/api/branches/');
      setBranches(res.data);
      if (!isBranchManager && res.data.length > 0 && !selectedBranchId) {
        setSelectedBranchId(String(res.data[0].id));
      }
    } catch (err) {
      console.error('Failed to load branches', err);
    }
  };

  const fetchMasterInventory = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get('/api/inventory/master');
      setItems(res.data);
    } catch (err) {
      setError('Failed to fetch master inventory.');
    } finally {
      setLoading(false);
    }
  };

  const fetchBranchStock = async (bId) => {
    try {
      setLoadingBranchStock(true);
      const res = await api.get(`/api/inventory/branch/${bId}`);
      setBranchStock(res.data);
    } catch (err) {
      setError('Failed to fetch branch stock.');
    } finally {
      setLoadingBranchStock(false);
    }
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.post('/api/inventory/master', {
        item_name: formData.item_name,
        size: formData.size,
        unit_price: parseFloat(formData.unit_price),
        quantity_available: parseInt(formData.quantity_available, 10),
        min_stock_threshold: parseInt(formData.min_stock_threshold, 10),
      });
      setSuccess(`Added '${formData.item_name} (${formData.size})' to master catalog.`);
      setShowAddModal(false);
      fetchMasterInventory();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to add item.');
    }
  };

  const openRestock = (item) => {
    setSelectedItem(item);
    setRestockQty(item.quantity_available);
    setRestockPrice(item.unit_price);
    setShowRestockModal(true);
  };

  const handleRestock = async (e) => {
    e.preventDefault();
    if (!selectedItem) return;
    setError('');
    setSuccess('');
    try {
      await api.put(`/api/inventory/master/${selectedItem.id}`, {
        quantity_available: parseInt(restockQty, 10),
        unit_price: parseFloat(restockPrice),
      });
      setSuccess(`Updated stock for '${selectedItem.item_name} (${selectedItem.size})'.`);
      setShowRestockModal(false);
      fetchMasterInventory();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update item.');
    }
  };

  // Helper to determine applicable sizes for an item
  const getApplicableSizes = (itemName) => {
    const nameLower = itemName.toLowerCase();
    if (
      nameLower.includes('shirt') ||
      nameLower.includes('jacket') ||
      nameLower.includes('sweater') ||
      nameLower.includes('t-shirt') ||
      nameLower.includes('ceremonial') ||
      nameLower.includes('fireman')
    ) {
      return ['38', '40', '42', '44', '46'];
    } else if (nameLower.includes('trouser') || nameLower.includes('pant')) {
      return ['30', '32', '34', '36', '38', '40'];
    } else if (nameLower.includes('shoe') || nameLower.includes('boot')) {
      return ['6', '7', '8', '9', '10', '11'];
    }
    return ['Free'];
  };

  const openSplitModal = (stockRow) => {
    const itemName = stockRow.master_item?.item_name || stockRow.item_name;
    const unassignedQty = stockRow.quantity_available;
    const applicableSizes = getApplicableSizes(itemName);

    const initialAlloc = {};
    applicableSizes.forEach((sz) => {
      initialAlloc[sz] = '';
    });

    setSplitItem({
      item_name: itemName,
      branch_id: parseInt(selectedBranchId, 10),
      unassigned_qty: unassignedQty,
      applicableSizes,
    });
    setSizeAllocations(initialAlloc);
    setShowSplitModal(true);
  };

  const handleSplitSubmit = async (e) => {
    e.preventDefault();
    if (!splitItem) return;

    setError('');
    setSuccess('');

    const allocationsList = Object.entries(sizeAllocations)
      .map(([size, q]) => ({
        size,
        quantity: parseInt(q, 10) || 0,
      }))
      .filter((a) => a.quantity > 0);

    const totalAllocated = allocationsList.reduce((sum, a) => sum + a.quantity, 0);

    if (totalAllocated === 0) {
      alert('Please allocate quantity to at least one size.');
      return;
    }

    if (totalAllocated > splitItem.unassigned_qty) {
      alert(`Cannot allocate ${totalAllocated} units! Only ${splitItem.unassigned_qty} unassigned units available.`);
      return;
    }

    try {
      setSubmittingSplit(true);
      const res = await api.post('/api/inventory/branch/split-size', {
        branch_id: splitItem.branch_id,
        item_name: splitItem.item_name,
        allocations: allocationsList,
      });

      setSuccess(res.data.message || 'Successfully split stock into sizes.');
      setShowSplitModal(false);
      fetchBranchStock(selectedBranchId);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to split stock into sizes.');
    } finally {
      setSubmittingSplit(false);
    }
  };

  const filteredItems = items.filter(
    (it) =>
      it.item_name.toLowerCase().includes(search.toLowerCase()) ||
      it.size.toLowerCase().includes(search.toLowerCase())
  );

  const filteredBranchStock = branchStock.filter((it) => {
    const name = it.master_item?.item_name || '';
    const sz = it.master_item?.size || '';
    return name.toLowerCase().includes(search.toLowerCase()) || sz.toLowerCase().includes(search.toLowerCase());
  });

  const totalAllocatedInModal = Object.values(sizeAllocations).reduce(
    (sum, val) => sum + (parseInt(val, 10) || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Boxes className="w-6 h-6 text-blue-600" />
            Inventory & Size Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Master size catalogue, branch live inventory, and 1-click splitting of unassigned legacy stock.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* View Mode Switcher */}
          <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
            <button
              onClick={() => setViewMode('HO_MASTER')}
              className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                viewMode === 'HO_MASTER'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              HO Master Catalog
            </button>
            <button
              onClick={() => setViewMode('BRANCH_STOCK')}
              className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                viewMode === 'BRANCH_STOCK'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Branch Stock & Splitting
            </button>
          </div>

          {isHOAdmin && viewMode === 'HO_MASTER' && (
            <button
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add New Size Variant
            </button>
          )}
        </div>
      </div>

      {/* Notifications */}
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
      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          {viewMode === 'BRANCH_STOCK' && !isBranchManager && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                Branch:
              </span>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="bg-slate-50 border border-slate-300 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.state})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder={viewMode === 'HO_MASTER' ? 'Search master items, sizes...' : 'Filter branch stock...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <button
          onClick={viewMode === 'HO_MASTER' ? fetchMasterInventory : () => fetchBranchStock(selectedBranchId)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 transition cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Stock
        </button>
      </div>

      {/* VIEW 1: HO MASTER INVENTORY */}
      {viewMode === 'HO_MASTER' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Item Name</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4 text-right">HO Stock Available</th>
                  <th className="py-3 px-4 text-center">Min Threshold</th>
                  <th className="py-3 px-4">Status</th>
                  {isHOAdmin && <th className="py-3 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400 font-sans">
                      Loading Master Inventory...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400 font-sans">
                      No items found matching criteria.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item, idx) => {
                    const isLow = item.quantity_available <= item.min_stock_threshold;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 px-4 text-slate-400">{idx + 1}</td>
                        <td className="py-3 px-4 font-sans font-semibold text-slate-900">
                          {item.item_name}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-700">
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] ${
                              item.size === 'Unassigned'
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : item.size === 'Free'
                                ? 'bg-slate-100 text-slate-700 border-slate-200'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {item.size}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-slate-900">
                          ₹{parseFloat(item.unit_price).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900">
                          {item.quantity_available} units
                        </td>
                        <td className="py-3 px-4 text-center text-slate-500">
                          {item.min_stock_threshold}
                        </td>
                        <td className="py-3 px-4">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-full text-[11px] font-semibold">
                              <AlertCircle className="w-3 h-3" />
                              Low Stock
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-[11px] font-medium">
                              Sufficient
                            </span>
                          )}
                        </td>
                        {isHOAdmin && (
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => openRestock(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200 transition cursor-pointer"
                            >
                              <Edit className="w-3 h-3" />
                              Restock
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
      )}

      {/* VIEW 2: BRANCH STOCK & SIZE SPLITTING */}
      {viewMode === 'BRANCH_STOCK' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Item Name</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4 text-right">Available Branch Stock</th>
                  <th className="py-3 px-4 text-center">Returned / Used</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {loadingBranchStock ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 font-sans">
                      Loading branch stock...
                    </td>
                  </tr>
                ) : filteredBranchStock.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 font-sans">
                      No stock records found for this branch.
                    </td>
                  </tr>
                ) : (
                  filteredBranchStock.map((row, idx) => {
                    const itemName = row.master_item?.item_name || '';
                    const size = row.master_item?.size || '';
                    const unitPrice = row.master_item?.unit_price || 0;
                    const isUnassigned = size === 'Unassigned' && row.quantity_available > 0;

                    return (
                      <tr key={row.id} className={`transition ${isUnassigned ? 'bg-amber-50/50' : 'hover:bg-slate-50/60'}`}>
                        <td className="py-3 px-4 text-slate-400">{idx + 1}</td>
                        <td className="py-3 px-4 font-sans font-semibold text-slate-900">
                          {itemName}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-bold ${
                              size === 'Unassigned'
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : size === 'Free'
                                ? 'bg-slate-100 text-slate-700 border-slate-200'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {size}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-slate-900">
                          ₹{parseFloat(unitPrice).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900">
                          {row.quantity_available} units
                        </td>
                        <td className="py-3 px-4 text-center text-slate-500">
                          {row.returned_used_quantity}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isUnassigned ? (
                            <button
                              onClick={() => openSplitModal(row)}
                              className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer"
                              title="Distribute legacy unassigned stock into concrete sizes"
                            >
                              <Scissors className="w-3.5 h-3.5" />
                              Split into Sizes
                            </button>
                          ) : (
                            <span className="text-slate-400 text-[11px] font-sans">Ready</span>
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
      )}

      {/* MODAL: SPLIT UNASSIGNED STOCK INTO CONCRETE SIZES */}
      {showSplitModal && splitItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div className="flex items-center gap-2">
                <span className="p-2 bg-amber-100 text-amber-800 rounded-lg">
                  <Scissors className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Split Unassigned Stock into Sizes
                  </h2>
                  <p className="text-xs text-slate-500">
                    Item: <strong>{splitItem.item_name}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSplitModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSplitSubmit} className="space-y-4 text-xs">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between font-mono">
                <span className="text-amber-900 font-semibold font-sans">Unassigned Stock to Distribute:</span>
                <strong className="text-base text-amber-950 font-bold">
                  {splitItem.unassigned_qty} units
                </strong>
              </div>

              <div className="space-y-2.5">
                <label className="block font-bold text-slate-700">
                  Enter Quantities for Each Size:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {splitItem.applicableSizes.map((sz) => (
                    <div key={sz} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-slate-800 font-mono">Size {sz}</span>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max={splitItem.unassigned_qty}
                        placeholder="0"
                        value={sizeAllocations[sz] || ''}
                        onChange={(e) =>
                          setSizeAllocations((prev) => ({
                            ...prev,
                            [sz]: e.target.value,
                          }))
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono font-bold text-slate-900 bg-white text-right focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Counter / Balance check */}
              <div
                className={`p-3 rounded-xl border flex items-center justify-between text-xs font-mono font-bold ${
                  totalAllocatedInModal === splitItem.unassigned_qty
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : totalAllocatedInModal > splitItem.unassigned_qty
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : 'bg-blue-50 border-blue-200 text-blue-900'
                }`}
              >
                <span>Total Allocated: {totalAllocatedInModal} / {splitItem.unassigned_qty}</span>
                <span>
                  {totalAllocatedInModal === splitItem.unassigned_qty
                    ? '✓ Complete (0 remaining)'
                    : totalAllocatedInModal > splitItem.unassigned_qty
                    ? `⚠️ Exceeded by ${totalAllocatedInModal - splitItem.unassigned_qty}!`
                    : `Remaining: ${splitItem.unassigned_qty - totalAllocatedInModal}`}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowSplitModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    submittingSplit ||
                    totalAllocatedInModal === 0 ||
                    totalAllocatedInModal > splitItem.unassigned_qty
                  }
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-lg font-bold shadow-xs transition cursor-pointer"
                >
                  {submittingSplit ? 'Splitting Stock...' : 'Confirm & Update Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Item Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-xl shadow-2xl border border-slate-200 p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">
              Add New Uniform Item to HO Catalog
            </h2>
            <form onSubmit={handleAddItem} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  value={formData.item_name}
                  onChange={(e) => setFormData({ ...formData, item_name: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Size Variant</label>
                  <input
                    type="text"
                    required
                    value={formData.size}
                    onChange={(e) => setFormData({ ...formData, size: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Base Price (INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={formData.unit_price}
                    onChange={(e) => setFormData({ ...formData, unit_price: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Opening Stock</label>
                  <input
                    type="number"
                    required
                    value={formData.quantity_available}
                    onChange={(e) => setFormData({ ...formData, quantity_available: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Min Threshold</label>
                  <input
                    type="number"
                    required
                    value={formData.min_stock_threshold}
                    onChange={(e) => setFormData({ ...formData, min_stock_threshold: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition"
                >
                  Save Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Restock Modal */}
      {showRestockModal && selectedItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-xl shadow-2xl border border-slate-200 p-6">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Restock {selectedItem.item_name}
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Size: <span className="font-mono font-bold text-slate-800">{selectedItem.size}</span>
            </p>

            <form onSubmit={handleRestock} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">New Available Stock</label>
                <input
                  type="number"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white font-mono font-bold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unit Price (INR)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={restockPrice}
                  onChange={(e) => setRestockPrice(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRestockModal(false)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition"
                >
                  Update Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
