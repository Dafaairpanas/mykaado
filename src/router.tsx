import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { App } from './App';

import Dashboard from './pages/Dashboard';
import FlashcardSetup from './pages/FlashcardSetup';
import Flashcard from './pages/Flashcard';
import FlashcardHistory from './pages/FlashcardHistory';
import Kanji from './pages/Kanji';
import Kotoba from './pages/Kotoba';
import Bunpou from './pages/Bunpou';
import BunpouFlashcardSetup from './pages/BunpouFlashcardSetup';
import Renshuu from './pages/Renshuu';
import RenshuuSim from './pages/RenshuuSim';
import Settings from './pages/Settings';
import Ringkasan from './pages/Ringkasan';
import Progress from './pages/Progress';
const NihongoFyp = lazy(() => import('./pages/NihongoFyp'));
import AdminDashboard from './pages/AdminDashboard';
import AdminLogin from './pages/AdminLogin';
import AdminRenshuu from './pages/AdminRenshuu';
import AdminRenshuuEdit from './pages/AdminRenshuuEdit';
import AdminFlashcard from './pages/AdminFlashcard';
import AnkiDecks from './pages/anki/AnkiDecks';
import AnkiDeckDetail from './pages/anki/AnkiDeckDetail';
import AnkiStudy from './pages/anki/AnkiStudy';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { path: '/', element: <Dashboard /> },
      { path: '/flashcard/setup', element: <FlashcardSetup /> },
      { path: '/flashcard', element: <Flashcard /> },
      { path: '/flashcard/history', element: <FlashcardHistory /> },
      { path: '/kanji', element: <Kanji /> },
      { path: '/kotoba', element: <Kotoba /> },
      { path: '/kotoba/:source', element: <Kotoba /> },
      { path: '/kotoba/:source/:chapter', element: <Kotoba /> },
      { path: '/bunpou', element: <Bunpou /> },
      { path: '/bunpou/flashcard', element: <BunpouFlashcardSetup /> },
      { path: '/renshuu', element: <Renshuu /> },
      { path: '/renshuu/:simId', element: <RenshuuSim /> },
      { path: '/settings', element: <Settings /> },
      { path: '/ringkasan', element: <Ringkasan /> },
      { path: '/progress', element: <Progress /> },
      { path: '/fyp', element: <NihongoFyp /> },
      { path: '/anki', element: <Navigate to="/flashcard/setup?filter=custom" replace /> },
      { path: '/anki/:deckId', element: <AnkiDeckDetail /> },
      { path: '/anki/:deckId/study', element: <AnkiStudy /> },
      { path: '/adminadit', element: <AdminDashboard /> },
      { path: '/adminadit/login', element: <AdminLogin /> },
      { path: '/adminadit/flashcard', element: <AdminFlashcard /> },
      { path: '/adminadit/renshuu', element: <AdminRenshuu /> },
      { path: '/adminadit/renshuu/:simId', element: <AdminRenshuuEdit /> },
    ],
  },
]);
