import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import PasswordInput from '../components/common/PasswordInput';
import StateBranchSelector from '../components/common/StateBranchSelector';
import {
  ShieldCheck,
  User,
  Mail,
  Phone,
  Briefcase,
  Building,
  ArrowRight,
  Shield,
  FileSpreadsheet,
  KeyRound,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  BadgeInfo,
  X,
} from 'lucide-react';

export default function Login() {
  const [activeView, setActiveView] = useState('LOGIN'); // 'LOGIN' | 'REGISTER'
  const [showDemoAccess, setShowDemoAccess] = useState(false);

  // Login State
  const [emailOrEmpId, setEmailOrEmpId] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [submittingLogin, setSubmittingLogin] = useState(false);

  // Register State
  const [publicBranches, setPublicBranches] = useState([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [branchesError, setBranchesError] = useState('');
  const [regForm, setRegForm] = useState({
    full_name: '',
    employee_id: '',
    email: '',
    phone: '',
    designation: '',
    requested_branch_id: '',
    password: '',
    confirm_password: '',
  });
  const [regError, setRegError] = useState('');
  const [regSuccess, setRegSuccess] = useState('');
  const [submittingReg, setSubmittingReg] = useState(false);

  // Forgot Password Modal State
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState('');
  const [submittingForgot, setSubmittingForgot] = useState(false);

  const { login } = useAuth();

  const fetchPublicBranches = async () => {
    try {
      setBranchesLoading(true);
      setBranchesError('');
      const res = await api.get('/api/auth/public-branches');
      const raw = res.data;
      const list = Array.isArray(raw) ? raw : raw?.branches || raw?.data || [];
      setPublicBranches(list);
      if (list.length === 0) {
        setBranchesError('No active branches returned by server.');
      }
    } catch (err) {
      setBranchesError('Could not load branches from server. Please check backend connection.');
    } finally {
      setBranchesLoading(false);
    }
  };

  useEffect(() => {
    fetchPublicBranches();
  }, []);

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    setSubmittingLogin(true);
    try {
      await login(emailOrEmpId, password);
      window.location.href = '/';
    } catch (err) {
      setLoginError(
        err.response?.data?.detail || 'Failed to authenticate. Please check credentials.'
      );
      setSubmittingLogin(false);
    }
  };

  const handleQuickFill = (demoEmail, demoPassword) => {
    setActiveView('LOGIN');
    setEmailOrEmpId(demoEmail);
    setPassword(demoPassword);
    setLoginError('');
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setRegError('');
    setRegSuccess('');

    if (regForm.password.length < 6) {
      setRegError('Password must be at least 6 characters long.');
      return;
    }
    if (regForm.password !== regForm.confirm_password) {
      setRegError('Password and Confirm Password do not match.');
      return;
    }

    setSubmittingReg(true);
    try {
      const payload = {
        ...regForm,
        requested_branch_id: regForm.requested_branch_id
          ? parseInt(regForm.requested_branch_id, 10)
          : null,
      };
      const res = await api.post('/api/auth/register', payload);
      setRegSuccess(
        res.data?.message || 'Registration submitted! Please wait for Head Office Admin approval.'
      );
      setRegForm({
        full_name: '',
        employee_id: '',
        email: '',
        phone: '',
        designation: '',
        requested_branch_id: '',
        password: '',
        confirm_password: '',
      });
    } catch (err) {
      setRegError(err.response?.data?.detail || 'Registration failed. Please verify inputs.');
    } finally {
      setSubmittingReg(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccess('');
    setSubmittingForgot(true);
    try {
      const res = await api.post('/api/auth/forgot-password', {
        email_or_emp_id: forgotIdentifier,
        phone: forgotPhone,
      });
      setForgotSuccess(
        res.data?.message ||
          'Password reset request sent! Head Office Admin has been notified to reset your password.'
      );
    } catch (err) {
      setForgotError(
        err.response?.data?.detail || 'Could not verify your Email/Employee ID and Phone.'
      );
    } finally {
      setSubmittingForgot(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div
        className={`w-full ${
          activeView === 'REGISTER' ? 'max-w-lg' : 'max-w-md'
        } bg-white border border-slate-200 rounded-2xl shadow-xl p-7 sm:p-8 transition-all`}
      >
        {/* Brand */}
        <div className="text-center mb-5">
          <div className="w-12 h-12 bg-blue-600 text-white rounded-xl mx-auto flex items-center justify-center shadow-md mb-3">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Security Agency Uniform ERP
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Financial Ledger & Branch Inventory Management System
          </p>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl mb-5 border border-slate-200">
          <button
            type="button"
            onClick={() => {
              setActiveView('LOGIN');
              setRegSuccess('');
              setRegError('');
            }}
            className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
              activeView === 'LOGIN'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveView('REGISTER');
              setLoginError('');
            }}
            className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
              activeView === 'REGISTER'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            New User? Register Here
          </button>
        </div>

        {/* =================================================================
            LOGIN VIEW
            ================================================================= */}
        {activeView === 'LOGIN' && (
          <>
            {loginError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {loginError}
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  Email or Employee ID
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={emailOrEmpId}
                    onChange={(e) => setEmailOrEmpId(e.target.value)}
                    placeholder="name@securityerp.com or EMP-101"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 uppercase">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotError('');
                      setForgotSuccess('');
                      setShowForgotModal(true);
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <PasswordInput
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              <button
                type="submit"
                disabled={submittingLogin}
                className="w-full mt-2 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-60 cursor-pointer"
              >
                {submittingLogin ? 'Authenticating...' : 'Sign In to Dashboard'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Collapsible Quick Demo Access */}
            <div className="mt-6 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDemoAccess((s) => !s)}
                className="w-full flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-400 hover:text-slate-600 uppercase tracking-wider cursor-pointer"
              >
                <span>Quick Demo Access (Dev)</span>
                {showDemoAccess ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {showDemoAccess && (
                <div className="mt-3 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickFill('admin@securityerp.com', 'adminpassword123')}
                    className="w-full py-1.5 px-3 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Shield className="w-3.5 h-3.5 text-blue-600" />
                      HO Super Admin
                    </span>
                    <span className="text-[10px] text-slate-400">admin@securityerp.com</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleQuickFill('manager.indore@securityerp.com', 'managerpassword123')
                    }
                    className="w-full py-1.5 px-3 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Building className="w-3.5 h-3.5 text-emerald-600" />
                      Branch Manager (Indore)
                    </span>
                    <span className="text-[10px] text-slate-400">manager.indore@...</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleQuickFill('accounts@securityerp.com', 'accountspassword123')
                    }
                    className="w-full py-1.5 px-3 bg-slate-50 hover:bg-purple-50 hover:border-purple-200 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 flex items-center justify-between transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-purple-600" />
                      Accounts & Payroll Lead
                    </span>
                    <span className="text-[10px] text-slate-400">accounts@...</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {/* =================================================================
            REGISTER VIEW
            ================================================================= */}
        {activeView === 'REGISTER' && (
          <>
            {regSuccess ? (
              <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-3">
                <div className="w-11 h-11 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-emerald-950">
                  Registration Submitted — Pending Head Office Approval
                </h3>
                <p className="text-xs text-emerald-800 leading-relaxed">{regSuccess}</p>
                <button
                  type="button"
                  onClick={() => {
                    setRegSuccess('');
                    setActiveView('LOGIN');
                  }}
                  className="mt-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3">
                {regError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                    {regError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                      Full Name *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={regForm.full_name}
                        onChange={(e) => setRegForm({ ...regForm, full_name: e.target.value })}
                        placeholder="e.g. Rahul Verma"
                        className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                      Employee ID *
                    </label>
                    <div className="relative">
                      <BadgeInfo className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={regForm.employee_id}
                        onChange={(e) => setRegForm({ ...regForm, employee_id: e.target.value })}
                        placeholder="e.g. EMP-204"
                        className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                      Email Address *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={regForm.email}
                        onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                        placeholder="name@balajigrup.com"
                        className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                      Contact / WhatsApp (10 digits) *
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={regForm.phone}
                        onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                        placeholder="9826012345"
                        className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                    Designation
                  </label>
                  <div className="relative">
                    <Briefcase className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={regForm.designation}
                      onChange={(e) => setRegForm({ ...regForm, designation: e.target.value })}
                      placeholder="e.g. Branch Coordinator"
                      className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <StateBranchSelector
                    branches={publicBranches}
                    selectedBranchId={regForm.requested_branch_id}
                    onBranchChange={(bId) =>
                      setRegForm({ ...regForm, requested_branch_id: bId })
                    }
                    includeHeadOffice={true}
                    stateLabel="Requested State"
                    branchLabel="Requested Branch"
                  />
                  {branchesLoading && (
                    <p className="text-[10px] text-slate-400 mt-1">Loading branches...</p>
                  )}
                  {branchesError && (
                    <div className="mt-1 flex items-center justify-between text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                      <span>{branchesError}</span>
                      <button
                        type="button"
                        onClick={fetchPublicBranches}
                        className="font-bold underline text-amber-900 ml-2 cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                      Password (min 6) *
                    </label>
                    <PasswordInput
                      required
                      minLength={6}
                      value={regForm.password}
                      onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                      placeholder="••••••"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                      Confirm Password *
                    </label>
                    <PasswordInput
                      required
                      minLength={6}
                      value={regForm.confirm_password}
                      onChange={(e) =>
                        setRegForm({ ...regForm, confirm_password: e.target.value })
                      }
                      placeholder="••••••"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingReg}
                  className="w-full mt-2 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-60 cursor-pointer"
                >
                  {submittingReg ? 'Submitting Request...' : 'Submit Registration for HO Approval'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </>
        )}
      </div>

      {/* =================================================================
          FORGOT PASSWORD MODAL
          ================================================================= */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-100 text-amber-700 rounded-lg">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Forgot Password</h3>
                  <p className="text-[11px] text-slate-500">
                    Request a password reset from Head Office Admin
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleForgotSubmit} className="p-6 space-y-4">
              {forgotError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                  {forgotError}
                </div>
              )}
              {forgotSuccess ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                  <p className="text-xs font-semibold text-emerald-900">{forgotSuccess}</p>
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="mt-2 px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Registered Email or Employee ID
                    </label>
                    <input
                      type="text"
                      required
                      value={forgotIdentifier}
                      onChange={(e) => setForgotIdentifier(e.target.value)}
                      placeholder="name@balajigrup.com or EMP-101"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Registered Contact Number (10 digits)
                    </label>
                    <input
                      type="tel"
                      required
                      value={forgotPhone}
                      onChange={(e) => setForgotPhone(e.target.value)}
                      placeholder="9826012345"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowForgotModal(false)}
                      className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingForgot}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {submittingForgot ? 'Sending...' : 'Notify HO Admin'}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
