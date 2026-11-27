import React from 'react';

export function IdleTimeoutModal({ onExtend, onLogout }: { onExtend: () => void; onLogout: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" role="dialog" aria-modal="true">
      <div className="bg-white rounded shadow-lg p-6 w-full max-w-md space-y-4">
        <h2 className="text-lg font-semibold">Session expiring</h2>
        <p>Your session will expire soon due to inactivity.</p>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onLogout}>
            Logout
          </button>
          <button className="btn btn-primary" onClick={onExtend}>
            Extend session
          </button>
        </div>
      </div>
    </div>
  );
}
