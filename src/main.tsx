import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { initClientMonitoring } from './lib/monitoring.ts';
import './index.css';

initClientMonitoring();

createRoot(document.getElementById('root')!).render(<App />);
