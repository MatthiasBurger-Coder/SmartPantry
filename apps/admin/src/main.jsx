import { LoggerProvider } from './LoggerProvider';
import { Account } from './Account';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Administration } from './Administration';

createRoot(document.getElementById('root')).render(<LoggerProvider>{location.pathname === '/diagnose' ? <Administration /> : <Account />}</LoggerProvider>);
