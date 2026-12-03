import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { ToastContainer, ToastMessage } from './ui/AdminUI';
import { AdminOverviewPanel } from './admin/AdminOverviewPanel';
import { AdminAccountManagement } from './admin/AdminAccountManagement';
import { AdminClassesPanel } from './admin/AdminClassesPanel';
import { AdminGlobalActivityPanel } from './admin/AdminGlobalActivityPanel';
import { AdminSuspiciousLogPanel } from './admin/AdminSuspiciousLogPanel';

export const AdminDashboard: React.FC = () => {
  const {
    currentUser,
    activeTab,
    latestHighSeverityAlert,
    clearLatestHighSeverityAlert,
  } = useApp();

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    setToasts(prev => [...prev, { ...toast, id }].slice(-4));
    window.setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 5500);
  }, []);

  // Live Toast alert for high-severity security events
  useEffect(() => {
    if (!latestHighSeverityAlert) return;
    pushToast({
      type: 'error',
      title: `Peringatan Keamanan Tinggi: ${latestHighSeverityAlert.jenis}`,
      description: latestHighSeverityAlert.ringkasan,
    });
    clearLatestHighSeverityAlert();
  }, [latestHighSeverityAlert, pushToast, clearLatestHighSeverityAlert]);

  const renderSection = () => {
    switch (activeTab) {
      case 'admin_accounts':
      case 'admin_teachers':
        return <AdminAccountManagement onToast={pushToast} />;
      case 'admin_classes':
        return <AdminClassesPanel onToast={pushToast} />;
      case 'admin_activity':
        return <AdminGlobalActivityPanel onToast={pushToast} />;
      case 'admin_suspicious':
      case 'admin_audit':
        return <AdminSuspiciousLogPanel onToast={pushToast} />;
      case 'admin_overview':
      default:
        return <AdminOverviewPanel onToast={pushToast} />;
    }
  };

  return (
    <div className="space-y-8 animate-fadeIn pb-12 font-poppins">
      {/* Admin Greeting Header */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] font-display tracking-tight">
          Halo, {currentUser?.name || 'Admin'}
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
          Kelola akun pendidik dan siswa, awasi aktivitas kelas secara baca-saja, pantau anomali keamanan, serta cadangkan basis data.
        </p>
      </div>

      {/* Routed Admin Sub-View */}
      {renderSection()}

      {/* Shared Live Toasts */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
