import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import '@/styles/index.css';
import { App } from './App';
import { ToastProvider } from '@/contexts/ToastContext';
import { DialogProvider } from '@/contexts/DialogContext';
import { PwaProvider } from '@/contexts/PwaContext';

// Roteador de dados (necessário para bloquear a saída com alterações não salvas).
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <PwaProvider>
        <ToastProvider>
          <DialogProvider>
            <App />
          </DialogProvider>
        </ToastProvider>
      </PwaProvider>
    ),
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
