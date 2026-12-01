import React, { useState, useEffect, useMemo } from 'react';
import api from '../api/axios';
import { getWhatsAppUrl } from '../utils/whatsapp';
import { formatDateTime } from '../utils/date';
import StateBranchSelector from '../components/common/StateBranchSelector';
import {
  Users,
  UserCheck,
  UserX,
  KeyRound,
  Search,
  Shield,
  Building,
  CheckCircle2,
  XCircle,
  Edit3,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  X,
} from 'lucide-react';

export default function UserManagement() {
  const [activeTab, setActiveTab] = useState('PENDING'); // 'PENDING' | 'ALL' | 'RESETS'
  const [users, setUsers] = useState([]);
  const [pendingResets, setPendingResets] = useState([]);
  const [counts, setCounts] = useState({ pending_approvals: 0, pending_resets: 0, total_users: 0 });
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [banner, setBanner] = useState({ type: '', text: '' });

  // Approve Modal
  const [approveModalUser, setApproveModalUser] = useState(null);
  const [approveRole, setApproveRole] = useState('BRANCH_MANAGER');
  const [approveBranchId, setApproveBranchId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reject Modal
  const [rejectModalUser, setRejectModalUser] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  // Edit User Modal
  const [editModalUser, setEditModalUser] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    role: 'BRANCH_MANAGER',
    branch_id: '',
    phone: '',
    designation: '',
    is_active: true,
  });

  // Temp Password Result Modal
  const [tempPwdModal, setTempPwdModal] = useState(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  const fetchAll = async () => {
    try {
      setLoading(true);
      const [usersRes, branchesRes] = await Promise.all([
        api.get('/api/users?approval_status=ALL'),
        api.get('/api/branches/'),
      ]);
      setUsers(usersRes.data?.users || []);
      setPendingResets(usersRes.data?.pending_reset_requests || []);
      setCounts(usersRes.data?.counts || { pending_approvals: 0, pending_resets: 0, total_users: 0 });
      setBranches(branchesRes.data || []);
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.detail || 'Failed to load users.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const pendingUsers = useMemo(
    () => users.filter((u) => u.approval_status === 'PENDING'),
    [users]
  );

  const filteredAllUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.employee_id || '').toLowerCase().includes(q) ||
        (u.branch_name || '').toLowerCase().includes(q)
    );
  }, [users, searchTerm]);

  const openApproveModal = (u) => {
    setApproveModalUser(u);
    setApproveRole(u.requested_branch_id ? 'BRANCH_MANAGER' : 'HO_ADMIN');
    setApproveBranchId(u.requested_branch_id ? String(u.requested_branch_id) : '');
  };

  const handleApproveSubmit = async (e) => {
    e.preventDefault();
    if (approveRole === 'BRANCH_MANAGER' && !approveBranchId) {
      setBanner({ type: 'error', text: 'Please select an Assigned Branch for Branch Manager.' });
      return;
    }
    try {
      setSubmitting(true);
      await api.post(`/api/users/${approveModalUser.id}/approve`, {
        role: approveRole,
        branch_id: approveRole === 'BRANCH_MANAGER' ? parseInt(approveBranchId, 10) : null,
      });
      setBanner({ type: 'success', text: `${approveModalUser.name} approved successfully.` });
      setApproveModalUser(null);
      await fetchAll();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.detail || 'Approval failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectReason.trim()) return;
    try {
      setSubmitting(true);
      await api.post(`/api/users/${rejectModalUser.id}/reject`, {
        rejection_reason: rejectReason.trim(),
      });
      setBanner({ type: 'success', text: `Registration for ${rejectModalUser.name} rejected.` });
      setRejectModalUser(null);
      setRejectReason('');
      await fetchAll();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.detail || 'Rejection failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (u) => {
    setEditModalUser(u);
    setEditForm({
      name: u.name || '',
      role: u.role || 'BRANCH_MANAGER',
      branch_id: u.branch_id ? String(u.branch_id) : '',
      phone: u.phone || '',
      designation: u.designation || '',
      is_active: !!u.is_active,
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await api.patch(`/api/users/${editModalUser.id}`, {
        name: editForm.name,
        role: editForm.role,
        branch_id:
          editForm.role === 'BRANCH_MANAGER' && editForm.branch_id
            ? parseInt(editForm.branch_id, 10)
            : null,
        phone: editForm.phone,
        designation: editForm.designation,
        is_active: editForm.is_active,
      });
      setBanner({ type: 'success', text: `Updated ${editForm.name} successfully.` });
      setEditModalUser(null);
      await fetchAll();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.detail || 'Update failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (u) => {
    try {
      await api.patch(`/api/users/${u.id}`, { is_active: !u.is_active });
      setBanner({
        type: 'success',
        text: `${u.name} is now ${!u.is_active ? 'Active' : 'Deactivated'}.`,
      });
      await fetchAll();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.detail || 'Status update failed.' });
    }
  };

  const handleAdminResetPassword = async (userId) => {
    try {
      setSubmitting(true);
      const res = await api.post(`/api/users/${userId}/admin-reset-password`, {});
      setTempPwdModal(res.data);
      setCopiedPwd(false);
      await fetchAll();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.detail || 'Password reset failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const copyTempPassword = () => {
    if (!tempPwdModal?.temp_password) return;
    navigator.clipboard?.writeText(tempPwdModal.temp_password);
    setCopiedPwd(true);
    setTimeout(() => setCopiedPwd(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" />
            Users & Access Control
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Approve new staff registrations, assign strict branch access, and manage password resets
          </p>
        </div>
        <button
          onClick={fetchAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {banner.text && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
            banner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          <span>{banner.text}</span>
          <button onClick={() => setBanner({ type: '', text: '' })} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          onClick={() => setActiveTab('PENDING')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
            activeTab === 'PENDING'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          Pending Approvals
          {counts.pending_approvals > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-rose-500 text-white">
              {counts.pending_approvals}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('ALL')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
            activeTab === 'ALL'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          Active & All Users ({counts.total_users})
        </button>

        <button
          onClick={() => setActiveTab('RESETS')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
            activeTab === 'RESETS'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          Password Reset Requests
          {counts.pending_resets > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500 text-white">
              {counts.pending_resets}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: PENDING APPROVALS */}
      {activeTab === 'PENDING' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          {pendingUsers.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No pending user registrations awaiting approval.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <th className="p-3.5 font-semibold">Applicant</th>
                    <th className="p-3.5 font-semibold">Employee ID</th>
                    <th className="p-3.5 font-semibold">Contact & Email</th>
                    <th className="p-3.5 font-semibold">Designation</th>
                    <th className="p-3.5 font-semibold">Requested Branch</th>
                    <th className="p-3.5 font-semibold">Registered</th>
                    <th className="p-3.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="p-3.5 font-bold text-slate-900">{u.name}</td>
                      <td className="p-3.5 font-mono text-slate-700">{u.employee_id || '-'}</td>
                      <td className="p-3.5">
                        <div className="text-slate-900">{u.email}</div>
                        <div className="text-[11px] text-slate-500">{u.phone || '-'}</div>
                      </td>
                      <td className="p-3.5 text-slate-700">{u.designation || '-'}</td>
                      <td className="p-3.5">
                        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded font-medium">
                          {u.requested_branch_name || 'Head Office'}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-500">{formatDateTime(u.created_at)}</td>
                      <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => openApproveModal(u)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve & Assign
                        </button>
                        <button
                          onClick={() => {
                            setRejectModalUser(u);
                            setRejectReason('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-semibold cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ACTIVE & ALL USERS */}
      {activeTab === 'ALL' && (
        <div className="space-y-3">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by Name, Employee ID, Email, Branch..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <th className="p-3.5 font-semibold">User</th>
                    <th className="p-3.5 font-semibold">Emp ID</th>
                    <th className="p-3.5 font-semibold">Role</th>
                    <th className="p-3.5 font-semibold">Assigned Branch</th>
                    <th className="p-3.5 font-semibold">Status</th>
                    <th className="p-3.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAllUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{u.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {u.email} {u.phone ? `• ${u.phone}` : ''}
                        </div>
                      </td>
                      <td className="p-3.5 font-mono text-slate-700">{u.employee_id || '-'}</td>
                      <td className="p-3.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            u.role === 'HO_ADMIN'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : u.role === 'ACCOUNTS'
                              ? 'bg-purple-50 text-purple-700 border border-purple-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {u.role === 'HO_ADMIN' ? (
                            <Shield className="w-3 h-3" />
                          ) : (
                            <Building className="w-3 h-3" />
                          )}
                          {u.role}
                        </span>
                      </td>
                      <td className="p-3.5 font-medium text-slate-700">
                        {u.branch_name || (u.role === 'BRANCH_MANAGER' ? 'Unassigned' : 'Head Office (All)')}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              u.approval_status === 'REJECTED'
                                ? 'bg-rose-100 text-rose-700'
                                : u.approval_status === 'PENDING'
                                ? 'bg-amber-100 text-amber-700'
                                : u.is_active
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {u.approval_status !== 'APPROVED'
                              ? u.approval_status
                              : u.is_active
                              ? 'ACTIVE'
                              : 'INACTIVE'}
                          </span>
                          {u.approval_status === 'APPROVED' && (
                            <button
                              onClick={() => handleToggleActive(u)}
                              className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                            >
                              {u.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => openEditModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-semibold cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          onClick={() => handleAdminResetPassword(u.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-md font-semibold cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" />
                          Reset Pwd
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PASSWORD RESET REQUESTS */}
      {activeTab === 'RESETS' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          {pendingResets.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No pending password reset requests.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <th className="p-3.5 font-semibold">User</th>
                    <th className="p-3.5 font-semibold">Emp ID</th>
                    <th className="p-3.5 font-semibold">Phone</th>
                    <th className="p-3.5 font-semibold">Role / Branch</th>
                    <th className="p-3.5 font-semibold">Requested At</th>
                    <th className="p-3.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingResets.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{r.user_name}</div>
                        <div className="text-[11px] text-slate-500">{r.email}</div>
                      </td>
                      <td className="p-3.5 font-mono">{r.employee_id || '-'}</td>
                      <td className="p-3.5">{r.phone || '-'}</td>
                      <td className="p-3.5">
                        {r.role} {r.branch_name ? `• ${r.branch_name}` : ''}
                      </td>
                      <td className="p-3.5 text-slate-500">{formatDateTime(r.requested_at)}</td>
                      <td className="p-3.5 text-right">
                        <button
                          onClick={() => handleAdminResetPassword(r.user_id)}
                          disabled={submitting}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Reset & Generate Temp Password
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* APPROVE MODAL */}
      {approveModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Approve & Assign Role: {approveModalUser.name}
              </h3>
              <button onClick={() => setApproveModalUser(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleApproveSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">
                  Assign System Role *
                </label>
                <select
                  value={approveRole}
                  onChange={(e) => setApproveRole(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="BRANCH_MANAGER">BRANCH_MANAGER (Single Branch Only)</option>
                  <option value="ACCOUNTS">ACCOUNTS (Payroll & Reports)</option>
                  <option value="HO_ADMIN">HO_ADMIN (Full Super Admin)</option>
                </select>
              </div>
              {approveRole === 'BRANCH_MANAGER' && (
                <StateBranchSelector
                  branches={branches}
                  selectedBranchId={approveBranchId}
                  onBranchChange={(bId) => setApproveBranchId(bId)}
                  requiredBranch={true}
                  stateLabel="State *"
                  branchLabel="Assign Branch (Mandatory) *"
                />
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApproveModalUser(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold cursor-pointer"
                >
                  {submitting ? 'Approving...' : 'Confirm Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REJECT MODAL */}
      {rejectModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Reject Registration: {rejectModalUser.name}
              </h3>
              <button onClick={() => setRejectModalUser(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleRejectSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">
                  Rejection Reason (Mandatory) *
                </label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Enter reason why this registration is rejected..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectModalUser(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold cursor-pointer"
                >
                  {submitting ? 'Rejecting...' : 'Reject User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER MODAL */}
      {editModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Edit User: {editModalUser.name}</h3>
              <button onClick={() => setEditModalUser(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 uppercase mb-1">Phone</label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 uppercase mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={editForm.designation}
                    onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">Role</label>
                <select
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="BRANCH_MANAGER">BRANCH_MANAGER</option>
                  <option value="ACCOUNTS">ACCOUNTS</option>
                  <option value="HO_ADMIN">HO_ADMIN</option>
                </select>
              </div>
              {editForm.role === 'BRANCH_MANAGER' && (
                <StateBranchSelector
                  branches={branches}
                  selectedBranchId={editForm.branch_id}
                  onBranchChange={(bId) => setEditForm({ ...editForm, branch_id: bId })}
                  requiredBranch={true}
                  stateLabel="State *"
                  branchLabel="Assigned Branch *"
                />
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditModalUser(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TEMP PASSWORD GENERATED MODAL */}
      {tempPwdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-600" />
                Temporary Password Generated
              </h3>
              <button onClick={() => setTempPwdModal(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Share this temporary password with <strong>{tempPwdModal.name}</strong>. They will be
              required to change it immediately upon next login.
            </p>
            <div className="p-3.5 bg-slate-100 border border-slate-300 rounded-xl flex items-center justify-between">
              <span className="font-mono text-base font-bold text-slate-900">
                {tempPwdModal.temp_password}
              </span>
              <button
                onClick={copyTempPassword}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedPwd ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              {tempPwdModal.phone && (
                <a
                  href={getWhatsAppUrl(
                    tempPwdModal.phone,
                    `Hello ${tempPwdModal.name},\n\nYour Balaji Uniform ERP password has been reset by Head Office.\nLogin ID: ${tempPwdModal.employee_id || tempPwdModal.email}\nTemporary Password: ${tempPwdModal.temp_password}\n\nPlease log in and set your new password immediately.`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                >
                  Share on WhatsApp
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                onClick={() => setTempPwdModal(null)}
                className="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
