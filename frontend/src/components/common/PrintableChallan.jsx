import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatDate, formatDateTime } from '../../utils/date';

export default function PrintableChallan({ dispatch, onClose }) {
  if (!dispatch) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-3xl rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Toolbar (hidden when printing) */}
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 print:hidden">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Printable Dispatch Challan
            </span>
            <span className="font-mono text-sm font-bold text-slate-900">
              {dispatch.challan_no}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition shadow-sm"
            >
              <Printer className="w-4 h-4" />
              Print Challan
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Area */}
        <div id="printable-area" className="p-8 overflow-y-auto bg-white text-slate-900 relative">
          {/* Cancelled Watermark & Banner */}
          {dispatch.status === 'CANCELLED' && (
            <div className="mb-6 p-4 bg-red-50 border-2 border-red-500 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-red-800">
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 bg-red-600 text-white font-black text-sm uppercase rounded tracking-widest shadow-xs">
                  VOID / CANCELLED
                </span>
                <div>
                  <p className="text-xs font-bold text-red-900">
                    This challan was CANCELLED. All items have been returned to HO inventory.
                  </p>
                  <p className="text-[11px] text-red-700 mt-0.5">
                    Reason: <span className="font-semibold italic">"{dispatch.cancel_reason || 'N/A'}"</span>
                  </p>
                </div>
              </div>
              {dispatch.cancelled_at && (
                <div className="text-left sm:text-right text-[11px] text-red-600 font-mono">
                  Cancelled On: {formatDateTime(dispatch.cancelled_at)}
                  {dispatch.cancelled_by_name && <span> by {dispatch.cancelled_by_name}</span>}
                </div>
              )}
            </div>
          )}
          {/* Header */}
          <div className="border-b-2 border-slate-900 pb-4 mb-6">
            <div className="flex justify-between items-start">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 uppercase">
                  Balaji Security Services Pvt. Ltd.
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  Head Office Uniform Stock & Asset Management Division
                </p>
                <p className="text-xs text-slate-500">
                  Regd Office: Corporate Towers, Plot 42, Super Corridor, Indore (M.P.)
                </p>
              </div>
              <div className="text-right">
                <span className="inline-block bg-slate-900 text-white text-xs font-bold px-3 py-1 uppercase tracking-wider rounded">
                  Stock Transfer Challan
                </span>
                <p className="text-sm font-mono font-bold mt-2 text-blue-900">
                  {dispatch.challan_no}
                </p>
                <p className="text-xs text-slate-500 font-mono">
                  Date: {formatDateTime(dispatch.dispatched_at)}
                </p>
              </div>
            </div>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-2 gap-6 p-4 bg-slate-50 border border-slate-200 rounded-lg mb-6 text-sm">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase">Destination Branch</p>
              <p className="font-bold text-slate-900 text-base mt-0.5">
                {dispatch.branch?.name || `Branch #${dispatch.branch_id}`}
              </p>
              <p className="text-xs text-slate-600">
                Code: <span className="font-mono font-semibold">{dispatch.branch?.code || 'N/A'}</span>
              </p>
              <p className="text-xs text-slate-600">
                City: {dispatch.branch?.city} | Manager: {dispatch.branch?.manager_name}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase">Dispatch & Transport Details</p>
              <p className="text-xs text-slate-700 mt-1">
                Dispatched By: Storekeeper #{dispatch.dispatched_by}
              </p>
              <p className="text-xs text-slate-700">
                Status: <span className="font-semibold">{dispatch.status === 'READY_TO_DISPATCH' ? 'Ready to Dispatch (Packed at HO)' : dispatch.status}</span>
              </p>
              {dispatch.courier_name ? (
                <div className="mt-1 space-y-0.5">
                  <p className="text-xs text-blue-900 font-medium">
                    Courier / Transport: <span className="font-bold">{dispatch.courier_name}</span>
                  </p>
                  {(dispatch.docket_no || dispatch.courier_tracking_no) && (
                    <p className="text-xs text-slate-700 font-mono">
                      Docket / LR / Tracking No: <span className="font-bold text-slate-900">{dispatch.docket_no || dispatch.courier_tracking_no}</span>
                    </p>
                  )}
                  {dispatch.dispatch_date && (
                    <p className="text-xs text-slate-600 font-mono">
                      Handover / Dispatch Date: <span className="font-medium text-slate-800">{formatDateTime(dispatch.dispatch_date)}</span>
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-2 pt-2 border-t border-dashed border-slate-300 space-y-1 text-slate-500 font-mono text-[11px]">
                  <p>Courier / Transport: __________________________</p>
                  <p>Docket / LR / Tracking: __________________________</p>
                  <p>Dispatch Handover Date: __________________________</p>
                </div>
              )}
              {dispatch.received_at && (
                <p className="text-xs text-emerald-700 font-medium font-mono mt-1">
                  Received On: {formatDateTime(dispatch.received_at)}
                </p>
              )}
            </div>
          </div>

          {/* Line Items Table */}
          <div className="border border-slate-200 rounded-lg overflow-hidden mb-6">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Item Description</th>
                  <th className="py-2.5 px-3">Size</th>
                  <th className="py-2.5 px-3 text-right">Unit Price</th>
                  <th className="py-2.5 px-3 text-right">Qty Sent</th>
                  <th className="py-2.5 px-3 text-right">Qty Received</th>
                  <th className="py-2.5 px-3 text-right">Total Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dispatch.items?.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-3 text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {item.master_item?.item_name || `Item #${item.master_item_id}`}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 font-mono">
                      {item.master_item?.size || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      ₹{parseFloat(item.unit_price).toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold font-mono">
                      {item.qty_sent}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                      {item.qty_received}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold font-mono text-slate-900">
                      ₹{(parseFloat(item.unit_price) * item.qty_sent).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                  <td colSpan={6} className="py-2.5 px-3 text-right uppercase text-xs">
                    Grand Total Value:
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-sm text-blue-900">
                    ₹{parseFloat(dispatch.total_value).toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {dispatch.discrepancy_note && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg mb-6 text-xs text-rose-800">
              <span className="font-bold">Discrepancy Note from Branch: </span>
              {dispatch.discrepancy_note}
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-12 pt-12 mt-8 border-t border-slate-200 text-xs text-center">
            <div>
              <div className="border-b border-slate-400 pb-12"></div>
              <p className="font-semibold text-slate-800 mt-2">Dispatched By (HO Storekeeper)</p>
              <p className="text-slate-400 text-[10px]">Name, Signature & Date</p>
            </div>
            <div>
              <div className="border-b border-slate-400 pb-12"></div>
              <p className="font-semibold text-slate-800 mt-2">Received By (Branch Manager)</p>
              <p className="text-slate-400 text-[10px]">Seal, Signature & Date</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
