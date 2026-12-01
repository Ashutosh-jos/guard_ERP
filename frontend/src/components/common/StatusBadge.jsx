import React from 'react';

const STATUS_CONFIGS = {
  // Dispatch Statuses
  READY_TO_DISPATCH: {
    bg: 'bg-amber-50 text-amber-800 border-amber-300',
    label: 'Ready to Dispatch',
    dot: 'bg-amber-500',
  },
  IN_TRANSIT: {
    bg: 'bg-blue-50 text-blue-700 border-blue-200',
    label: 'In Transit',
    dot: 'bg-blue-500',
  },
  RECEIVED: {
    bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    label: 'Received',
    dot: 'bg-emerald-500',
  },
  DISCREPANCY: {
    bg: 'bg-rose-50 text-rose-700 border-rose-200',
    label: 'Discrepancy',
    dot: 'bg-rose-500',
  },
  CANCELLED: {
    bg: 'bg-red-50 text-red-700 border-red-300',
    label: 'Cancelled',
    dot: 'bg-red-500',
  },

  // Guard Issue Statuses
  COMPLETED: {
    bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    label: 'Completed',
    dot: 'bg-emerald-500',
  },
  PENDING_FOC_APPROVAL: {
    bg: 'bg-blue-50 text-blue-700 border-blue-200',
    label: 'Pending FOC Approval',
    dot: 'bg-blue-500',
  },
  REJECTED: {
    bg: 'bg-rose-50 text-rose-700 border-rose-200',
    label: 'Rejected',
    dot: 'bg-rose-500',
  },

  // FOC Statuses
  PENDING: {
    bg: 'bg-amber-50 text-amber-700 border-amber-200',
    label: 'Pending',
    dot: 'bg-amber-500',
  },
  APPROVED: {
    bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    label: 'Approved',
    dot: 'bg-emerald-500',
  },

  // Payroll Statuses
  DEDUCTED: {
    bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    label: 'Deducted',
    dot: 'bg-emerald-500',
  },
  FNF_RECOVERY: {
    bg: 'bg-purple-50 text-purple-700 border-purple-200',
    label: 'FnF Recovery',
    dot: 'bg-purple-500',
  },

  // Payment Modes
  FULL_CASH: {
    bg: 'bg-slate-100 text-slate-700 border-slate-300',
    label: 'Cash Payment',
  },
  FULL_UPI: {
    bg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    label: 'UPI Payment',
  },
  SALARY_2_MONTH_SPLIT: {
    bg: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    label: '2-Mo Salary Split (50/50)',
  },
  FOC: {
    bg: 'bg-purple-50 text-purple-700 border-purple-200',
    label: 'Free of Cost (FOC)',
  },
};

export default function StatusBadge({ status }) {
  const config = STATUS_CONFIGS[status] || {
    bg: 'bg-gray-100 text-gray-700 border-gray-200',
    label: status || 'Unknown',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${config.bg}`}
    >
      {config.dot && (
        <span className={`w-1.5 h-1.5 mr-1.5 rounded-full ${config.dot}`} />
      )}
      {config.label}
    </span>
  );
}
