import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DesktopLyricsApp } from './views/DesktopLyricsApp';
import './styles/materials.css';
import './styles/global.css';
import './styles/desktopLyrics.css';

const isDesktopLyricsWindow =
  new URLSearchParams(window.location.search).get('window') === 'desktop-lyrics';

if (isDesktopLyricsWindow) {
  document.documentElement.classList.add('desktop-lyrics-mode');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{isDesktopLyricsWindow ? <DesktopLyricsApp /> : <App />}</React.StrictMode>
);
