import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Tag,
  Building2,
  MapPin,
  Save,
  Trash2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Percent,
} from 'lucide-react';
import api from '../api/axios';

const INDIAN_STATES = [
  'Madhya Pradesh',
  'Maharashtra',
  'Gujarat',
  'Rajasthan',
  'Uttar Pradesh',
  'Chhattisgarh',
  'Delhi',
  'Karnataka',
];

export default function PricingRules() {
  const { isHOAdmin } = useAuth();
  const [scopeType, setScopeType] = useState('STATE'); // 'STATE' | 'BRANCH'
  const [selectedState, setSelectedState] = useState('Madhya Pradesh');
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [branches, setBranches] = useState([]);
  const [masterItems, setMasterItems] = useState([]);
  const [pricingRules, setPricingRules] = useState([]);
  const [editedPrices, setEditedPrices] = useState({}); // { [master_item_id]: price_str }

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    fetchRules();
  }, [scopeType, selectedState, selectedBranchId]);

  const fetchInitialData = async () => {
    try {
      setLoading(true);
      const [branchesRes, masterRes] = await Promise.all([
        api.get('/api/branches/'),
        api.get('/api/inventory/master'),
      ]);
      setBranches(branchesRes.data);
      if (branchesRes.data.length > 0) {
        setSelectedBranchId(branchesRes.data[0].id.toString());
      }
      setMasterItems(masterRes.data);
    } catch (err) {
      setError('Failed to load branches and master inventory.');
    } finally {
      setLoading(false);
    }
  };

  const fetchRules = async () => {
    try {
      setError('');
      let url = '/api/pricing/rules?';
      if (scopeType === 'STATE') {
        url += `state=${encodeURIComponent(selectedState)}`;
      } else if (selectedBranchId) {
        url += `branch_id=${selectedBranchId}`;
      }

      const res = await api.get(url);
      setPricingRules(res.data);

      // Initialize edited prices map
      const initialMap = {};
      res.data.forEach((r) => {
        initialMap[r.master_item_id] = r.custom_price.toString();
      });
      setEditedPrices(initialMap);
    } catch (err) {
      setError('Failed to load rate card rules.');
    }
  };

  const handlePriceChange = (masterItemId, val) => {
    setEditedPrices((prev) => ({
      ...prev,
      [masterItemId]: val,
    }));
  };

  const handleSaveRateCard = async () => {
    try {
      setSaving(true);
      setError('');
      setSuccess('');

      const itemsToUpsert = [];
      masterItems.forEach((item) => {
        const customVal = editedPrices[item.id];
        if (customVal && parseFloat(customVal) > 0) {
          itemsToUpsert.push({
            master_item_id: item.id,
            custom_price: parseFloat(customVal),
          });
        }
      });

      if (itemsToUpsert.length === 0) {
        setError('No custom prices entered to save.');
        setSaving(false);
        return;
      }

      const payload = {
        state: scopeType === 'STATE' ? selectedState : null,
        branch_id: scopeType === 'BRANCH' ? parseInt(selectedBranchId) : null,
        items: itemsToUpsert,
      };

      const res = await api.post('/api/pricing/rules/upsert', payload);
      setSuccess(res.data.message || 'Rate card saved successfully!');
      fetchRules();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save rate card.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRule = async (ruleId) => {
    if (!window.confirm('Revert this item to default fallback pricing?')) return;
    try {
      await api.delete(`/api/pricing/rules/${ruleId}`);
      setSuccess('Custom rate removed. Reverted to standard price.');
      fetchRules();
    } catch (err) {
      setError('Failed to delete pricing rule.');
    }
  };

  const handleCopyBaseRates = () => {
    const copyMap = {};
    masterItems.forEach((it) => {
      copyMap[it.id] = parseFloat(it.unit_price).toString();
    });
    setEditedPrices(copyMap);
    setSuccess('Base prices copied into custom inputs. Adjust and click Save.');
  };

  const selectedBranchObj = branches.find((b) => b.id.toString() === selectedBranchId);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              State & Branch Rate Cards
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              HO Admin Only
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Configure state-wise and branch-wise item pricing. Branch rates override state rates, which override master base rates.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleCopyBaseRates}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition cursor-pointer"
          >
            Copy Base Rates
          </button>
          <button
            onClick={handleSaveRateCard}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-medium shadow-sm transition cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Rate Card'}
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

      {/* Scope Selector Box */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setScopeType('STATE')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                scopeType === 'STATE'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              State-Wise Pricing
            </button>
            <button
              onClick={() => setScopeType('BRANCH')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                scopeType === 'BRANCH'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Branch-Specific Pricing
            </button>
          </div>

          <div className="text-xs text-slate-500 flex items-center gap-1">
            <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
            <span>Priority: Branch Rate → State Rate → Master Base Rate</span>
          </div>
        </div>

        {/* Dynamic Filters depending on scope */}
        <div className="flex flex-wrap items-center gap-4">
          {scopeType === 'STATE' ? (
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-700">Select State:</label>
              <select
                value={selectedState}
                onChange={(e) => setSelectedState(e.target.value)}
                className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 font-medium focus:ring-1 focus:ring-blue-600 focus:border-blue-600 outline-hidden"
              >
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-700">Select Target Branch:</label>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 font-medium focus:ring-1 focus:ring-blue-600 focus:border-blue-600 outline-hidden"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name} ({b.city}, {b.state || 'MP'})
                  </option>
                ))}
              </select>
              {selectedBranchObj && (
                <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[11px] font-medium border border-slate-200">
                  State: {selectedBranchObj.state || 'Madhya Pradesh'}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Pricing Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Uniform Item Pricing Table (
            {scopeType === 'STATE' ? selectedState : selectedBranchObj?.name || 'Branch'}
            )
          </h2>
          <span className="text-xs text-slate-500 font-medium">
            {masterItems.length} items catalogued
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100/70 text-slate-600 font-semibold border-b border-slate-200">
                <th className="py-2.5 px-4 w-12 text-center">#</th>
                <th className="py-2.5 px-4">Item Name</th>
                <th className="py-2.5 px-4">Size</th>
                <th className="py-2.5 px-4 text-right">Master Base Rate</th>
                <th className="py-2.5 px-4 text-right w-44">
                  {scopeType === 'STATE' ? 'State Rate (₹)' : 'Branch Rate (₹)'}
                </th>
                <th className="py-2.5 px-4 text-right">Margin / Delta</th>
                <th className="py-2.5 px-4 text-center">Active Rule</th>
                <th className="py-2.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Loading pricing catalog...
                  </td>
                </tr>
              ) : masterItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No master inventory items found. Add items in Master Inventory first.
                  </td>
                </tr>
              ) : (
                masterItems.map((item, idx) => {
                  const rule = pricingRules.find((r) => r.master_item_id === item.id);
                  const currentCustomVal = editedPrices[item.id] || '';
                  const basePrice = parseFloat(item.unit_price);
                  const customPrice = parseFloat(currentCustomVal);
                  const hasCustom = !isNaN(customPrice) && customPrice > 0;
                  const delta = hasCustom ? customPrice - basePrice : 0;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60 transition">
                      <td className="py-2.5 px-4 text-center text-slate-400 font-mono">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-slate-900">
                        {item.item_name}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded font-mono font-medium text-[11px] bg-slate-100 text-slate-700 border border-slate-200">
                          {item.size}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-600">
                        ₹{basePrice.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="relative inline-block w-36">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono">
                            ₹
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            placeholder={basePrice.toFixed(2)}
                            value={currentCustomVal}
                            onChange={(e) => handlePriceChange(item.id, e.target.value)}
                            className="w-full pl-6 pr-2 py-1 text-right font-mono font-semibold text-slate-900 border border-slate-200 rounded-md bg-white focus:ring-1 focus:ring-blue-600 focus:border-blue-600 outline-hidden text-xs"
                          />
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[11px]">
                        {hasCustom ? (
                          delta > 0 ? (
                            <span className="text-emerald-700 font-medium">
                              +₹{delta.toFixed(2)}
                            </span>
                          ) : delta < 0 ? (
                            <span className="text-red-700 font-medium">
                              -₹{Math.abs(delta).toFixed(2)}
                            </span>
                          ) : (
                            <span className="text-slate-400">Same as Base</span>
                          )
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        {rule ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Custom Active
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-50 text-slate-500 border border-slate-200">
                            Base Fallback
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        {rule && (
                          <button
                            onClick={() => handleDeleteRule(rule.id)}
                            className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition cursor-pointer"
                            title="Revert to default base rate"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
    </div>
  );
}
