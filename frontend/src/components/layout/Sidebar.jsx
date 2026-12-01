import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../api/axios';
import {
  LayoutDashboard,
  Boxes,
  Send,
  UserCheck,
  CheckCircle2,
  Wallet,
  Building2,
  Tag,
  TableProperties,
  FileSpreadsheet,
  BarChart3,
  History,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';

export function Sidebar({ isOpen, onClose }) {
  const { user, isHOAdmin, isBranchManager, isAccounts } = useAuth();
  const [userBadgeCount, setUserBadgeCount] = useState(0);

  useEffect(() => {
    if (!isHOAdmin) return;
    const fetchUserBadges = async () => {
      try {
        const res = await api.get('/api/users?approval_status=PENDING');
        setUserBadgeCount(res.data?.counts?.total_badge || 0);
      } catch {}
    };
    fetchUserBadges();
    const timer = setInterval(fetchUserBadges, 60000);
    return () => clearInterval(timer);
  }, [isHOAdmin]);

  const navItems = [
    {
      to: '/',
      label: 'Dashboard',
      icon: LayoutDashboard,
      allowed: true,
    },
    {
      to: '/master-inventory',
      label: 'HO Master Inventory',
      icon: Boxes,
      allowed: isHOAdmin,
    },
    {
      to: '/dispatches',
      label: isBranchManager ? 'Incoming Shipments' : 'Dispatches & Challans',
      icon: Send,
      allowed: true,
    },
    {
      to: '/guard-issues',
      label: 'Guard Uniform Issues',
      icon: UserCheck,
      allowed: isBranchManager || isHOAdmin,
    },
    {
      to: '/foc-approvals',
      label: 'FOC Approvals',
      icon: CheckCircle2,
      allowed: isHOAdmin,
    },
    {
      to: '/ledger',
      label: 'Branch Cash Ledger',
      icon: Wallet,
      allowed: true,
    },
    {
      to: '/branches',
      label: 'Branches & Coordinators',
      icon: Building2,
      allowed: isHOAdmin,
    },
    {
      to: '/pricing',
      label: 'Rate Cards & Pricing',
      icon: Tag,
      allowed: isHOAdmin,
    },
    {
      to: '/recovery',
      label: 'Recovery Matrix',
      icon: TableProperties,
      allowed: true,
    },
    {
      to: '/payroll',
      label: 'Salary Deductions & Excel',
      icon: FileSpreadsheet,
      allowed: isBranchManager || isAccounts || isHOAdmin,
    },
    {
      to: '/executive-reports',
      label: 'Stock & Executive Reports',
      icon: BarChart3,
      allowed: true,
    },
    {
      to: '/users',
      label: 'Users & Access',
      icon: Users,
      allowed: isHOAdmin,
      badge: userBadgeCount,
    },
    {
      to: '/audit',
      label: 'Audit Trail',
      icon: History,
      allowed: isHOAdmin,
    },
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed lg:static top-0 bottom-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-sm tracking-tight text-slate-900 block leading-tight">
                UNIFORM ERP
              </span>
              <span className="text-[10px] uppercase font-semibold text-blue-600 tracking-wider block">
                Security Ledger
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 lg:hidden rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems
            .filter((item) => item.allowed)
            .map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => onClose()}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-all ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 font-semibold border-l-3 border-blue-600'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="flex-1">{item.label}</span>
                  {item.badge > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded-full">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
        </nav>

        {/* Footer info badge */}
        <div className="p-3 border-t border-slate-100 bg-slate-50/50">
          <div className="p-2.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-500">
            <p className="font-semibold text-slate-800">
              {isHOAdmin ? 'Head Office Mode' : isBranchManager ? 'Branch Scoped Mode' : 'Accounts Mode'}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Strict ACID ledger & 24h cron alerts active.
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
