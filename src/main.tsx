import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { router } from './app/router';
import './styles/directory.css';
import './styles/globals.css';

createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />);
