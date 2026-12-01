import React, { useState, useEffect } from 'react';
import { History, Search, Shield, Filter, RefreshCw } from 'lucide-react';
import api from '../api/axios';
import { formatDateTime } from '../utils/date';

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedModule, setSelectedModule] = useState('');

  useEffect(() => {
    fetchLogs();
  }, [selectedModule]);

  const fetchLogs = async () => {
    try {
      setLoading(true);
      let url = '/api/audit/logs?limit=150';
      if (selectedModule) url += `&module=${selectedModule}`;
      const res = await api.get(url);
      setLogs(res.data);
    } catch (err) {
      setError('Failed to fetch audit logs.');
    } finally {
      setLoading(false);
    }
  };

  const filteredLogs = logs.filter(
    (l) =>
      l.action.toLowerCase().includes(search.toLowerCase()) ||
      (l.actor_role && l.actor_role.toLowerCase().includes(search.toLowerCase())) ||
      JSON.stringify(l.details || {}).toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <History className="w-6 h-6 text-blue-600" />
            Global Enterprise Audit Trail
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Head Office immutable audit log tracking every inventory adjustment, dispatch, receiving confirmation, FOC review, and cash settlement.
          </p>
        </div>

        <button
          onClick={fetchLogs}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Trail
        </button>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between text-xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search action, user, or details..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <label className="text-slate-500 font-semibold">Module:</label>
          <select
            value={selectedModule}
            onChange={(e) => setSelectedModule(e.target.value)}
            className="p-1.5 border border-slate-200 rounded-lg text-xs bg-white"
          >
            <option value="">All Modules</option>
            <option value="INVENTORY">INVENTORY</option>
            <option value="DISPATCH">DISPATCH</option>
            <option value="GUARD_ISSUE">GUARD_ISSUE</option>
            <option value="FOC">FOC</option>
            <option value="LEDGER">LEDGER</option>
            <option value="PAYROLL">PAYROLL</option>
          </select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Module</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Branch</th>
                <th className="py-3 px-4">Audit Payload / Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400 font-sans">
                    Loading Audit Trail...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400 font-sans">
                    No audit records found.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3 px-4 text-slate-500 text-[11px] font-mono">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="py-3 px-4 font-sans">
                      <span className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded font-bold text-[10px]">
                        {log.module}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900 font-sans">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-sans">
                      {log.actor_role} #{log.actor_id}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {log.branch_id ? `Branch #${log.branch_id}` : 'HO Global'}
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-600 max-w-md truncate">
                      {JSON.stringify(log.details)}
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
