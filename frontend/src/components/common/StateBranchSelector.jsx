import React, { useState, useEffect, useMemo } from 'react';
import { MapPin, Building } from 'lucide-react';

/**
 * Reusable Cascading State -> Branch Selector (Pure JSX, Tailwind White Theme)
 * Supports:
 *  - includeHeadOffice: adds "Head Office (HO / Accounts)" option at top of State dropdown (sets branch_id = null/empty)
 *  - includeAll: adds "All States" & "All Branches" for reports/filters
 *  - auto-selects single branch when a State has only 1 branch (e.g., Maharashtra -> Pune)
 */
export default function StateBranchSelector({
  branches = [],
  selectedState: controlledState,
  onStateChange,
  selectedBranchId = '',
  onBranchChange,
  includeHeadOffice = false,
  includeAll = false,
  disabled = false,
  requiredBranch = false,
  stateLabel = 'State',
  branchLabel = 'Branch',
  compact = false,
  className = '',
}) {
  const [internalState, setInternalState] = useState(
    includeHeadOffice ? '__HO__' : includeAll ? 'ALL' : ''
  );

  const activeState = controlledState !== undefined ? controlledState : internalState;

  // Normalize branch fields across /api/auth/public-branches and /api/branches/
  const normalizedBranches = useMemo(() => {
    return (branches || []).map((b) => ({
      id: String(b.id),
      name: b.branch_name || b.name || '',
      code: b.branch_code || b.code || '',
      state: (b.state || 'Madhya Pradesh').trim(),
      city: b.city || '',
    }));
  }, [branches]);

  const uniqueStates = useMemo(() => {
    const sSet = new Set();
    normalizedBranches.forEach((b) => {
      if (b.state) sSet.add(b.state);
    });
    return Array.from(sSet).sort((a, b) => a.localeCompare(b));
  }, [normalizedBranches]);

  // Sync internal state when selectedBranchId is pre-filled (e.g. Edit/Approve modal)
  useEffect(() => {
    if (controlledState !== undefined) return;
    if (selectedBranchId) {
      const match = normalizedBranches.find((b) => b.id === String(selectedBranchId));
      if (match && match.state !== internalState) {
        setInternalState(match.state);
      }
    } else if (includeHeadOffice && !internalState) {
      setInternalState('__HO__');
    } else if (includeAll && !internalState) {
      setInternalState('ALL');
    }
  }, [selectedBranchId, normalizedBranches, controlledState, includeHeadOffice, includeAll]);

  const filteredBranches = useMemo(() => {
    if (activeState === '__HO__') return [];
    if (activeState === 'ALL' || !activeState) {
      return includeAll ? normalizedBranches : [];
    }
    return normalizedBranches.filter((b) => b.state === activeState);
  }, [normalizedBranches, activeState, includeAll]);

  const setStateVal = (val) => {
    if (onStateChange) onStateChange(val);
    if (controlledState === undefined) setInternalState(val);
  };

  const handleStateChange = (newState) => {
    setStateVal(newState);

    if (newState === '__HO__') {
      if (onBranchChange) onBranchChange('');
      return;
    }
    if (newState === 'ALL' || !newState) {
      if (onBranchChange) onBranchChange('');
      return;
    }

    const stateBranches = normalizedBranches.filter((b) => b.state === newState);
    if (stateBranches.length === 1) {
      // Auto-select single branch for faster UX
      if (onBranchChange) onBranchChange(stateBranches[0].id);
    } else {
      // Reset if current branch doesn't belong to new state
      const stillValid = stateBranches.some((b) => b.id === String(selectedBranchId));
      if (!stillValid && onBranchChange) {
        onBranchChange('');
      }
    }
  };

  const isHOSelected = activeState === '__HO__';
  const selectPad = compact ? 'py-1.5 text-xs' : 'py-2 text-xs';

  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${className}`}>
      {/* Dropdown 1: State */}
      <div>
        {stateLabel && (
          <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
            {stateLabel}
          </label>
        )}
        <div className="relative">
          <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            disabled={disabled}
            value={activeState}
            onChange={(e) => handleStateChange(e.target.value)}
            className={`w-full pl-8 pr-3 ${selectPad} border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-white text-slate-800 font-medium disabled:bg-slate-100 disabled:text-slate-500`}
          >
            {includeHeadOffice && (
              <option value="__HO__">Head Office (HO / Accounts)</option>
            )}
            {includeAll && <option value="ALL">All States</option>}
            {!includeHeadOffice && !includeAll && (
              <option value="">-- Select State --</option>
            )}
            {uniqueStates.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Dropdown 2: Branch */}
      <div>
        {branchLabel && (
          <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
            {branchLabel}
          </label>
        )}
        <div className="relative">
          <Building className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            disabled={disabled || isHOSelected || (!includeAll && !activeState)}
            required={requiredBranch && !isHOSelected}
            value={isHOSelected ? '' : String(selectedBranchId || '')}
            onChange={(e) => onBranchChange && onBranchChange(e.target.value)}
            className={`w-full pl-8 pr-3 ${selectPad} border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-white text-slate-800 font-medium disabled:bg-slate-100 disabled:text-slate-400`}
          >
            {isHOSelected ? (
              <option value="">Head Office (No Branch)</option>
            ) : includeAll ? (
              <option value="">All Branches</option>
            ) : !activeState ? (
              <option value="">Select State First</option>
            ) : (
              <option value="">-- Select Branch --</option>
            )}
            {filteredBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} {b.code ? `(${b.code})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
