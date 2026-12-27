import { LoggerProvider } from './LoggerProvider';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Administration } from './Administration';

createRoot(document.getElementById('root')).render(<LoggerProvider><Administration /></LoggerProvider>);
