import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Bell, LogOut, Shield, Building, AlertTriangle, ExternalLink, Check, Menu, KeyRound, ChevronDown, User } from 'lucide-react';
import api from '../../api/axios';
import { getWhatsAppUrl } from '../../utils/whatsapp';
import { formatDateTime } from '../../utils/date';
import ChangePasswordModal from '../common/ChangePasswordModal';

export function Topbar({ onToggleSidebar }) {
  const { user, logout, refreshUser, isHOAdmin } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const [showChangePwdModal, setShowChangePwdModal] = useState(false);
  const notifRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setShowNotifDropdown(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setShowProfileDropdown(false);
      }
    }
    if (showNotifDropdown || showProfileDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showNotifDropdown, showProfileDropdown]);

  const fetchNotifications = async () => {
    if (!isHOAdmin) return;
    try {
      setLoadingNotifs(true);
      const res = await api.get('/api/notifications/');
      setNotifications(res.data);
    } catch (err) {
      console.error('Failed to load notifications', err);
    } finally {
      setLoadingNotifs(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000); // 1 min refresh
    return () => clearInterval(interval);
  }, [isHOAdmin]);

  const markAsRead = async (notifId, e) => {
    e.stopPropagation();
    try {
      await api.patch(`/api/notifications/${notifId}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, is_read: true } : n))
      );
    } catch (err) {
      console.error('Failed to mark read', err);
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between shadow-xs">
      {/* Left: Mobile hamburger & breadcrumbs */}
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleSidebar}
          className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 lg:hidden transition"
          aria-label="Toggle navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="hidden sm:flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded-md border border-slate-200 text-xs font-medium text-slate-700">
            {isHOAdmin ? (
              <>
                <Shield className="w-3.5 h-3.5 text-blue-600" />
                <span>Head Office Super Admin</span>
              </>
            ) : user?.branch_id ? (
              <>
                <Building className="w-3.5 h-3.5 text-emerald-600" />
                <span>{user?.branch_name || user?.branch?.name || `Branch #${user.branch_id}`}</span>
              </>
            ) : (
              <>
                <Shield className="w-3.5 h-3.5 text-purple-600" />
                <span>Accounts & Payroll Department</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right: Actions, Notifications Bell & Profile */}
      <div className="flex items-center gap-3">
        {/* HO Overdue Notification Bell */}
        {isHOAdmin && (
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setShowNotifDropdown(!showNotifDropdown)}
              className="relative p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
              title="Overdue Dispatch Reminders"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 flex items-center justify-center min-w-4 h-4 px-1 text-[10px] font-bold text-white bg-rose-600 rounded-full animate-pulse">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Notification Dropdown */}
            {showNotifDropdown && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50">
                <div className="p-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      24h Overdue Alerts ({unreadCount})
                    </span>
                  </div>
                  <button
                    onClick={fetchNotifications}
                    className="text-xs text-blue-600 hover:underline font-medium"
                  >
                    Refresh
                  </button>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No overdue dispatch alerts at this time.
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const waMessage = `*Balaji Group - Overdue Uniform Dispatch Notice*\n\n${n.message}\n\nPlease confirm receiving stock immediately.`;
                      const targetPhone = n.branch?.coordinator_phone || n.branch?.phone || '';
                      const waUrl = getWhatsAppUrl(targetPhone, waMessage);

                      return (
                        <div
                          key={n.id}
                          className={`p-3 text-xs transition ${
                            n.is_read ? 'bg-white opacity-70' : 'bg-amber-50/40'
                          }`}
                        >
                          <div className="flex justify-between items-start gap-2">
                            <p className="font-medium text-slate-900 leading-snug">
                              {n.message}
                            </p>
                            {!n.is_read && (
                              <button
                                onClick={(e) => markAsRead(n.id, e)}
                                title="Mark as read"
                                className="p-1 hover:bg-slate-200 rounded text-slate-500 hover:text-emerald-700"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="mt-2 flex items-center justify-between pt-1 border-t border-slate-200/60">
                            <span className="text-[10px] text-slate-400 font-mono">
                              Cycle #{n.alert_cycle} | {formatDateTime(n.created_at)}
                            </span>
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-semibold transition"
                            >
                              WhatsApp
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* User Profile Dropdown */}
        <div className="relative pl-3 border-l border-slate-200" ref={profileRef}>
          <button
            type="button"
            onClick={() => setShowProfileDropdown((s) => !s)}
            className="flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-slate-100 transition cursor-pointer"
          >
            <div className="w-7 h-7 rounded-full bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center font-bold text-xs">
              {(user?.name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="text-left hidden sm:block">
              <p className="text-xs font-semibold text-slate-900 leading-none">
                {user?.name}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5 leading-none font-mono">
                {user?.employee_id || user?.email}
              </p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showProfileDropdown && (
            <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50">
              <div className="p-3.5 bg-slate-50 border-b border-slate-200 space-y-1">
                <p className="text-xs font-bold text-slate-900">{user?.name}</p>
                <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded text-[10px] font-bold">
                    {user?.role}
                  </span>
                  {user?.employee_id && (
                    <span className="px-2 py-0.5 bg-slate-200 text-slate-700 rounded text-[10px] font-mono font-semibold">
                      {user.employee_id}
                    </span>
                  )}
                </div>
                {user?.branch_name && (
                  <p className="text-[11px] text-emerald-700 font-semibold pt-0.5 flex items-center gap-1">
                    <Building className="w-3 h-3" />
                    {user.branch_name}
                  </p>
                )}
              </div>

              <div className="p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileDropdown(false);
                    setShowChangePwdModal(true);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                  Change Password
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Log Out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Change Password Modal (Auto-forced when must_change_password is true) */}
      <ChangePasswordModal
        isOpen={showChangePwdModal || !!user?.must_change_password}
        isForced={!!user?.must_change_password}
        onClose={() => setShowChangePwdModal(false)}
        onSuccess={refreshUser}
      />
    </header>
  );
}
