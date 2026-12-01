import React, { useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';

// Pages
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import MasterInventory from './pages/MasterInventory';
import Dispatches from './pages/Dispatches';
import GuardIssue from './pages/GuardIssue';
import FocApprovals from './pages/FocApprovals';
import BranchLedger from './pages/BranchLedger';
import Branches from './pages/Branches';
import PricingRules from './pages/PricingRules';
import RecoveryTracker from './pages/RecoveryTracker';
import PayrollExport from './pages/PayrollExport';
import AuditLogs from './pages/AuditLogs';
import ExecutiveReports from './pages/ExecutiveReports';
import UserManagement from './pages/UserManagement';

function ProtectedLayout() {
  const { user, loading, isHOAdmin } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
          <p className="text-xs text-slate-500 font-medium">Authenticating ERP Session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen flex bg-slate-50">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Topbar onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          <div className="max-w-7xl mx-auto">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route
                path="/master-inventory"
                element={isHOAdmin ? <MasterInventory /> : <Navigate to="/" replace />}
              />
              <Route path="/dispatches" element={<Dispatches />} />
              <Route path="/guard-issues" element={<GuardIssue />} />
              <Route
                path="/foc-approvals"
                element={isHOAdmin ? <FocApprovals /> : <Navigate to="/" replace />}
              />
              <Route path="/ledger" element={<BranchLedger />} />
              <Route
                path="/branches"
                element={isHOAdmin ? <Branches /> : <Navigate to="/" replace />}
              />
              <Route
                path="/pricing"
                element={isHOAdmin ? <PricingRules /> : <Navigate to="/" replace />}
              />
              <Route path="/recovery" element={<RecoveryTracker />} />
              <Route path="/payroll" element={<PayrollExport />} />
              <Route path="/executive-reports" element={<ExecutiveReports />} />
              <Route
                path="/users"
                element={isHOAdmin ? <UserManagement /> : <Navigate to="/" replace />}
              />
              <Route
                path="/audit"
                element={isHOAdmin ? <AuditLogs /> : <Navigate to="/" replace />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/" replace /> : <Login />}
      />
      <Route path="/*" element={<ProtectedLayout />} />
    </Routes>
  );
}
