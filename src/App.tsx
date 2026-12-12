import React from 'react';
import { AppContent } from './components/AppContent';
import { AuthGate } from './components/auth/AuthGate';
import { ToastProvider } from './components/shared/ToastProvider';
import './css/tailwind.css';

const App: React.FC = () => {
  return (
    <ToastProvider>
      <AuthGate>
        <AppContent />
      </AuthGate>
    </ToastProvider>
  );
};

export default App;
