import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatDate } from '../../utils/date';

export default function PrintableReceipt({ issue, onClose }) {
  if (!issue) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-2xl rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 print:hidden">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Guard Uniform Issue Receipt
            </span>
            <span className="font-mono text-sm font-bold text-slate-900">
              {issue.guard_ticket_no}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition shadow-sm"
            >
              <Printer className="w-4 h-4" />
              Print Receipt
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div id="printable-area" className="p-8 overflow-y-auto bg-white text-slate-900">
          <div className="border-b-2 border-slate-900 pb-4 mb-4 text-center">
            <h1 className="text-xl font-bold tracking-tight uppercase text-slate-900">
              Balaji Security Services Pvt. Ltd.
            </h1>
            <p className="text-xs text-slate-500">
              Security Personnel Uniform Acknowledgement & Deduction Slip
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 p-3 bg-slate-50 border border-slate-200 rounded text-xs mb-4">
            <div>
              <p><span className="text-slate-500">Guard Ticket No:</span> <strong className="font-mono">{issue.guard_ticket_no}</strong></p>
              <p><span className="text-slate-500">Guard Name:</span> <strong>{issue.guard_name}</strong></p>
              <p><span className="text-slate-500">Phone:</span> {issue.guard_phone || 'N/A'}</p>
            </div>
            <div>
              <p><span className="text-slate-500">Deployment Site:</span> <strong>{issue.site_name || 'General Pool'}</strong></p>
              <p><span className="text-slate-500">Payment Mode:</span> <strong className="text-blue-900">{issue.payment_mode}</strong></p>
              <p><span className="text-slate-500">Date Issued:</span> <strong className="font-mono">{formatDate(issue.issued_at)}</strong></p>
            </div>
          </div>

          <table className="w-full text-left border-collapse text-xs mb-4">
            <thead>
              <tr className="bg-slate-100 font-semibold border-b">
                <th className="py-2 px-3">Item</th>
                <th className="py-2 px-3 text-right">Price</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {issue.items?.map((it) => (
                <tr key={it.id}>
                  <td className="py-2 px-3 font-medium">
                    {it.master_item?.item_name} ({it.master_item?.size})
                  </td>
                  <td className="py-2 px-3 text-right font-mono">₹{parseFloat(it.unit_price).toFixed(2)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold">{it.qty}</td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">
                    ₹{(parseFloat(it.unit_price) * it.qty).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold border-t">
                <td colSpan={3} className="py-2 px-3 text-right">Total Payable:</td>
                <td className="py-2 px-3 text-right font-mono text-sm text-blue-900">
                  ₹{parseFloat(issue.total_amount).toFixed(2)}
                </td>
              </tr>
            </tfoot>
          </table>

          {issue.salary_deductions && issue.salary_deductions.length > 0 && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded text-xs mb-4">
              <p className="font-semibold text-blue-900 mb-1">2-Month Salary Deduction Schedule (50% - 50%):</p>
              <div className="grid grid-cols-2 gap-2 text-slate-700">
                {issue.salary_deductions.map((sd) => (
                  <div key={sd.id} className="p-2 bg-white rounded border border-blue-100">
                    <p>Installment #{sd.installment_number}: <strong className="font-mono">₹{parseFloat(sd.amount).toFixed(2)}</strong></p>
                    <p className="text-[10px] text-slate-500">Deduction Month: {sd.deduction_month} ({sd.status})</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-8 grid grid-cols-2 gap-8 text-center text-xs">
            <div>
              <div className="border-b border-slate-300 pb-8"></div>
              <p className="mt-2 text-slate-600">Guard Signature (I accept terms & uniform)</p>
            </div>
            <div>
              <div className="border-b border-slate-300 pb-8"></div>
              <p className="mt-2 text-slate-600">Branch Manager Signature & Seal</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
