import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  CheckCircle2,
  XCircle,
  FileText,
  Upload,
  Paperclip,
  Check,
  AlertTriangle,
  ExternalLink,
  Eye,
} from 'lucide-react';
import api from '../api/axios';
import StatusBadge from '../components/common/StatusBadge';

export default function FocApprovals() {
  const { isHOAdmin } = useAuth();
  const [focRequests, setFocRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modals
  const [selectedFoc, setSelectedFoc] = useState(null);
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [previewAttachmentUrl, setPreviewAttachmentUrl] = useState(null);

  // Approve form state
  const [reviewNote, setReviewNote] = useState('');
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchFocRequests();
  }, []);

  const fetchFocRequests = async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/foc/requests');
      setFocRequests(res.data);
    } catch (err) {
      setError('Failed to fetch FOC requests.');
    } finally {
      setLoading(false);
    }
  };

  const openApprove = (req) => {
    setSelectedFoc(req);
    setReviewNote('');
    setAttachmentFile(null);
    setShowApproveModal(true);
  };

  const openReject = (req) => {
    setSelectedFoc(req);
    setReviewNote('');
    setShowRejectModal(true);
  };

  const handleApproveSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      const formData = new FormData();
      if (reviewNote.trim()) {
        formData.append('review_note', reviewNote.trim());
      }
      if (attachmentFile) {
        formData.append('attachment', attachmentFile);
      }

      await api.post(`/api/foc/${selectedFoc.id}/approve`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      setSuccess(`FOC Request #${selectedFoc.id} approved successfully!`);
      setShowApproveModal(false);
      fetchFocRequests();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to approve FOC request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      const formData = new FormData();
      if (reviewNote.trim()) {
        formData.append('review_note', reviewNote.trim());
      }

      await api.post(`/api/foc/${selectedFoc.id}/reject`, formData);
      setSuccess(`FOC Request #${selectedFoc.id} rejected.`);
      setShowRejectModal(false);
      fetchFocRequests();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to reject FOC request.');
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
            <CheckCircle2 className="w-6 h-6 text-purple-600" />
            Free of Cost (FOC) Approvals & Proofs
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Uniform stock is deducted only upon Head Office Director approval. Supports uploaded proof documents.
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

      {/* FOC Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider">
                <th className="py-3 px-4">Req #</th>
                <th className="py-3 px-4">Branch</th>
                <th className="py-3 px-4">Guard Ticket & Name</th>
                <th className="py-3 px-4">Branch Justification</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Proof Attachment</th>
                <th className="py-3 px-4">Reviewed By</th>
                {isHOAdmin && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Loading FOC Requests...
                  </td>
                </tr>
              ) : focRequests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No FOC requests found.
                  </td>
                </tr>
              ) : (
                focRequests.map((foc) => (
                  <tr key={foc.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3 px-4 font-mono font-bold text-slate-500">
                      #{foc.id}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {foc.branch?.name || `Branch #${foc.branch_id}`}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-800">
                      <span className="font-mono text-blue-900 block">
                        {foc.guard_issue?.guard_ticket_no || 'GT-N/A'}
                      </span>
                      {foc.guard_issue?.guard_name || 'Guard'}
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-xs truncate">
                      {foc.reason}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={foc.status} />
                    </td>
                    <td className="py-3 px-4">
                      {foc.approval_attachment_url ? (
                        <a
                          href={`http://127.0.0.1:8000${foc.approval_attachment_url}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded text-xs font-semibold transition"
                        >
                          <Paperclip className="w-3 h-3" />
                          View Attachment
                        </a>
                      ) : (
                        <span className="text-slate-400 font-mono text-[11px]">None</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {foc.reviewed_by ? (
                        <div>
                          <span>HO Admin #{foc.reviewed_by}</span>
                          {foc.review_note && (
                            <span className="block text-[10px] text-slate-400 italic">
                              "{foc.review_note}"
                            </span>
                          )}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    {isHOAdmin && (
                      <td className="py-3 px-4 text-right space-x-1.5">
                        {foc.status === 'PENDING' ? (
                          <>
                            <button
                              onClick={() => openApprove(foc)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded shadow-xs transition cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => openReject(foc)}
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-medium rounded transition cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <span className="text-slate-400 text-xs">Reviewed</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Approve FOC Modal with Attachment Upload */}
      {showApproveModal && selectedFoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-xl shadow-2xl border border-slate-200 p-6">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Approve FOC Issuance
            </h2>
            <p className="text-xs text-slate-500 mb-4 font-mono">
              Request #{selectedFoc.id} — Branch Justification: "{selectedFoc.reason}"
            </p>

            <form onSubmit={handleApproveSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  HO Approval Remarks / Director Authorization
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Approved per Managing Director memo..."
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              {/* File Upload Field */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Attach Approval Proof Document (Optional)
                </label>
                <div className="border-2 border-dashed border-slate-300 rounded-lg p-3 text-center bg-slate-50/50 hover:bg-slate-50 transition">
                  <input
                    type="file"
                    id="foc-file"
                    accept=".jpg,.jpeg,.png,.pdf"
                    onChange={(e) => setAttachmentFile(e.target.files[0] || null)}
                    className="hidden"
                  />
                  <label htmlFor="foc-file" className="cursor-pointer block">
                    <Upload className="w-5 h-5 text-slate-400 mx-auto mb-1" />
                    <span className="text-xs text-blue-600 font-semibold hover:underline block">
                      {attachmentFile ? attachmentFile.name : 'Choose file or drag & drop'}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      JPG, PNG, PDF up to 5MB
                    </span>
                  </label>
                </div>
              </div>

              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800">
                Notice: Approving will atomically deduct the required uniform stock from the branch inventory.
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowApproveModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-700 cursor-pointer shadow-xs disabled:opacity-60"
                >
                  {submitting ? 'Approving...' : 'Confirm FOC Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject FOC Modal */}
      {showRejectModal && selectedFoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-xl shadow-2xl border border-slate-200 p-6">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Reject FOC Request
            </h2>
            <p className="text-xs text-slate-500 mb-4 font-mono">
              Request #{selectedFoc.id} will be marked as REJECTED. Branch stock will remain untouched.
            </p>

            <form onSubmit={handleRejectSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Rejection Reason / Remarks
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="e.g. Guard is not eligible for free replacement under company policy..."
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowRejectModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 bg-rose-600 text-white font-semibold rounded-lg hover:bg-rose-700 cursor-pointer shadow-xs disabled:opacity-60"
                >
                  {submitting ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
