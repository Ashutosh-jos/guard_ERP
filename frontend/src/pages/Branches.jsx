import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Building2,
  Download,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  RefreshCw,
  Phone,
  Mail,
  User,
  ShieldCheck,
  Edit2,
  X,
} from 'lucide-react';
import api from '../api/axios';

export default function Branches() {
  const { isHOAdmin } = useAuth();
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');

  // Bulk Upload Modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadSummary, setUploadSummary] = useState(null);

  // Edit Phone Modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState(null);
  const [editManagerName, setEditManagerName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCoordinatorName, setEditCoordinatorName] = useState('');
  const [editCoordinatorPhone, setEditCoordinatorPhone] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);

  useEffect(() => {
    fetchBranches();
  }, []);

  const fetchBranches = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get('/api/branches/');
      setBranches(res.data);
    } catch (err) {
      setError('Failed to fetch branches list.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const response = await api.get('/api/branches/bulk-template', {
        responseType: 'blob',
      });
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.setAttribute('download', 'Balaji_Branches_Bulk_Upload_Template.xlsx');
      document.body.appendChild(link);
      link.click();
      link.remove();
      setSuccess('Excel template downloaded successfully.');
    } catch (err) {
      setError('Failed to download Excel template.');
    }
  };

  const handleBulkUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      setError('Please select an Excel (.xlsx) file to upload.');
      return;
    }

    setUploading(true);
    setError('');
    setSuccess('');
    setUploadSummary(null);

    try {
      const formData = new FormData();
      formData.append('file', uploadFile);

      const res = await api.post('/api/branches/bulk-upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      setUploadSummary(res.data);
      setSuccess(
        `Bulk sync complete! Created: ${res.data.created_branches} branches, Updated: ${res.data.updated_branches} branches, Auto-synced: ${res.data.created_users + res.data.updated_users} coordinators.`
      );
      fetchBranches();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to upload branches Excel.');
    } finally {
      setUploading(false);
    }
  };

  const openEditModal = (b) => {
    setSelectedBranch(b);
    setEditManagerName(b.manager_name || '');
    setEditPhone(b.phone || '');
    setEditCoordinatorName(b.office_coordinator_name || '');
    setEditCoordinatorPhone(b.coordinator_phone || '');
    setShowEditModal(true);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!selectedBranch) return;
    setEditSubmitting(true);
    setError('');
    setSuccess('');

    try {
      await api.patch(`/api/branches/${selectedBranch.id}`, {
        manager_name: editManagerName.trim() || undefined,
        phone: editPhone.trim() || undefined,
      });
      setSuccess(`Updated contact details for ${selectedBranch.name}.`);
      setShowEditModal(false);
      fetchBranches();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update branch contact.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const filteredBranches = branches.filter((b) => {
    const q = search.toLowerCase();
    return (
      (b.code && b.code.toLowerCase().includes(q)) ||
      (b.name && b.name.toLowerCase().includes(q)) ||
      (b.city && b.city.toLowerCase().includes(q)) ||
      (b.office_coordinator_name && b.office_coordinator_name.toLowerCase().includes(q)) ||
      (b.manager_name && b.manager_name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Building2 className="w-6 h-6 text-blue-600" />
            Branches & Office Coordinators Directory
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Head Office centralized management. 1-Click Excel bulk upload auto-syncs branch profiles and creates login credentials for Office Coordinators.
          </p>
        </div>

        {isHOAdmin && (
          <div className="flex items-center gap-2.5">
            <button
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
              title="Download Excel format template"
            >
              <Download className="w-4 h-4 text-slate-600" />
              Download Template (.xlsx)
            </button>

            <button
              onClick={() => {
                setUploadSummary(null);
                setUploadFile(null);
                setShowUploadModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Bulk Upload Branches (Excel)
            </button>
          </div>
        )}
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
      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by code, city, coordinator, manager..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <button
          onClick={fetchBranches}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Branches ({filteredBranches.length})
        </button>
      </div>

      {/* Structured Enterprise Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider">
                <th className="py-3 px-4">Branch Code</th>
                <th className="py-3 px-4">Branch Name & Address</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Office Coordinator (Auto-Login)</th>
                <th className="py-3 px-4">Branch Manager</th>
                <th className="py-3 px-4 text-right">Pending Cash</th>
                <th className="py-3 px-4 text-center">Status</th>
                {isHOAdmin && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Loading Branches...
                  </td>
                </tr>
              ) : filteredBranches.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No branches found. Use "Bulk Upload Branches (Excel)" to import branches.
                  </td>
                </tr>
              ) : (
                filteredBranches.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3 px-4 font-mono font-bold text-blue-900">
                      {b.code}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-900 block">{b.name}</span>
                      {b.branch_address ? (
                        <span className="text-[10px] text-slate-400 block max-w-xs truncate">
                          {b.branch_address}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 italic">No street address</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <span className="font-medium">{b.city}</span>
                      <span className="text-[10px] text-slate-400 block">{b.state || 'Madhya Pradesh'}</span>
                    </td>
                    <td className="py-3 px-4">
                      {b.office_coordinator_name ? (
                        <div className="space-y-0.5">
                          <span className="font-semibold text-slate-900 flex items-center gap-1">
                            <User className="w-3 h-3 text-purple-600 shrink-0" />
                            {b.office_coordinator_name}
                          </span>
                          {b.coordinator_phone && (
                            <span className="text-[10px] text-slate-600 font-mono flex items-center gap-1">
                              <Phone className="w-2.5 h-2.5 text-emerald-600" />
                              {b.coordinator_phone}
                            </span>
                          )}
                          {b.coordinator_email && (
                            <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1 truncate max-w-[180px]">
                              <Mail className="w-2.5 h-2.5 text-blue-500" />
                              {b.coordinator_email}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11px] italic">Not assigned</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {b.manager_name ? (
                        <div className="space-y-0.5">
                          <span className="font-semibold text-slate-800">{b.manager_name}</span>
                          {b.phone && (
                            <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                              <Phone className="w-2.5 h-2.5 text-slate-400" />
                              {b.phone}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11px] italic">Not assigned</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      ₹{parseFloat(b.pending_cash_balance || 0).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          b.is_active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {b.is_active ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </td>
                    {isHOAdmin && (
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => openEditModal(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded font-medium transition cursor-pointer"
                          title="Edit Phone / Manager"
                        >
                          <Edit2 className="w-3 h-3" />
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk Upload Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xl rounded-xl shadow-2xl border border-slate-200 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Bulk Upload Branches & Coordinators (.xlsx)
                </h2>
              </div>
              <button
                onClick={() => setShowUploadModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBulkUpload} className="space-y-4 text-xs">
              <div className="border-2 border-dashed border-blue-200 bg-blue-50/40 rounded-xl p-6 text-center">
                <input
                  type="file"
                  id="excel-file-input"
                  accept=".xlsx, .xls"
                  onChange={(e) => setUploadFile(e.target.files[0] || null)}
                  className="hidden"
                />
                <label htmlFor="excel-file-input" className="cursor-pointer block">
                  <Upload className="w-8 h-8 text-blue-600 mx-auto mb-2" />
                  <span className="text-xs font-semibold text-blue-700 hover:underline block">
                    {uploadFile ? uploadFile.name : 'Select or Drop Balaji_Branches_Bulk_Upload_Template.xlsx'}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-1">
                    Excel file format (.xlsx) with header row
                  </span>
                </label>
              </div>

              {/* Upload Result Summary Box */}
              {uploadSummary && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Upload Summary Results:
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                    <div className="p-2 bg-emerald-50 border border-emerald-200 rounded">
                      <span className="text-[10px] text-emerald-700 block font-semibold">New Branches</span>
                      <strong className="text-sm font-mono text-emerald-900">{uploadSummary.created_branches}</strong>
                    </div>
                    <div className="p-2 bg-blue-50 border border-blue-200 rounded">
                      <span className="text-[10px] text-blue-700 block font-semibold">Updated Branches</span>
                      <strong className="text-sm font-mono text-blue-900">{uploadSummary.updated_branches}</strong>
                    </div>
                    <div className="p-2 bg-purple-50 border border-purple-200 rounded">
                      <span className="text-[10px] text-purple-700 block font-semibold">New User Logins</span>
                      <strong className="text-sm font-mono text-purple-900">{uploadSummary.created_users}</strong>
                    </div>
                    <div className="p-2 bg-amber-50 border border-amber-200 rounded">
                      <span className="text-[10px] text-amber-700 block font-semibold">Updated Logins</span>
                      <strong className="text-sm font-mono text-amber-900">{uploadSummary.updated_users}</strong>
                    </div>
                  </div>

                  {uploadSummary.errors && uploadSummary.errors.length > 0 && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-800 space-y-1">
                      <span className="font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                        Row Errors ({uploadSummary.errors.length}):
                      </span>
                      <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                        {uploadSummary.errors.map((err, i) => (
                          <li key={i}>
                            Row #{err.row} ({err.branch_code}): {err.error}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-between items-center pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="text-xs text-blue-600 hover:underline font-semibold"
                >
                  Download Blank Template
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => setShowUploadModal(false)}
                    className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={uploading || !uploadFile}
                    className="px-4 py-1.5 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 cursor-pointer shadow-xs disabled:opacity-60"
                  >
                    {uploading ? 'Processing & Upserting...' : 'Upload & Sync Database'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Contact Modal */}
      {showEditModal && selectedBranch && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-xl shadow-2xl border border-slate-200 p-6">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Edit Branch Manager Contact
            </h2>
            <p className="text-xs text-slate-500 mb-4 font-mono">
              {selectedBranch.name} ({selectedBranch.code})
            </p>

            <form onSubmit={handleEditSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Branch Manager Name
                </label>
                <input
                  type="text"
                  value={editManagerName}
                  onChange={(e) => setEditManagerName(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Manager Phone (10 digits)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 9826022222"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={editSubmitting}
                  onClick={() => setShowEditModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="px-4 py-1.5 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 cursor-pointer shadow-xs disabled:opacity-60"
                >
                  {editSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
