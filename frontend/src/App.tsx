import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { FeatureProvider } from './contexts/FeatureContext';
import { PresenceProvider } from './contexts/PresenceContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { Navbar } from './components/Navbar';
import { PwaUpdateToast } from './components/PwaUpdateToast';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SettingsPage } from './pages/SettingsPage';
import { UserProfilePage } from './pages/UserProfilePage';
import { MyCampaignsPage } from './pages/MyCampaignsPage';
import { JoinCampaignPage } from './pages/JoinCampaignPage';
import { CampaignForumPage } from './pages/CampaignForumPage';
import { CampaignCharactersPage } from './pages/CampaignCharactersPage';
import { CampaignNotesPage } from './pages/CampaignNotesPage';
import { CampaignCartesPage } from './pages/CampaignCartesPage';
import { CampaignCarteViewerPage } from './pages/CampaignCarteViewerPage';
import { CampaignCardGamePage } from './pages/CampaignCardGamePage';
import { CampaignFormPage } from './pages/CampaignFormPage';
import { GeneralForumPage } from './pages/GeneralForumPage';
import { TopicViewPage } from './pages/TopicViewPage';
import { MessagesPage } from './pages/MessagesPage';
import { MembersPage } from './pages/MembersPage';
import { AdministrationPage } from './pages/AdministrationPage';
import { ChatPage } from './pages/ChatPage';
import { FeedbackListPage } from './pages/FeedbackListPage';
import { FeedbackFormPage } from './pages/FeedbackFormPage';
import { FeedbackDetailPage } from './pages/FeedbackDetailPage';
import { SectionPlaceholderPage } from './pages/SectionPlaceholderPage';
import {
  HelpCircle,
} from 'lucide-react';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-slate-600 font-medium text-sm">Chargement de la session...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

// Redirection de l'ancienne URL /messages vers /messagerie
// (/messages?id=X vers /messagerie/view/X, pour les notifications existantes)
function MessagesRedirect() {
  const [searchParams] = useSearchParams();
  const id = searchParams.get('id');
  if (id) {
    return <Navigate to={`/messagerie/view/${id}`} replace />;
  }
  const params = new URLSearchParams(searchParams);
  params.delete('id');
  const qs = params.toString();
  return <Navigate to={`/messagerie${qs ? `?${qs}` : ''}`} replace />;
}

// Remet le scroll en haut de la fenêtre à chaque changement de page.
// En navigation SPA (sans rechargement), le navigateur ne le fait pas seul.
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    // Une ancre (#message-123) est gérée par la page elle-même (TopicViewPage)
    if (hash) return;
    // En navigation arrière/avant (POP), le navigateur restaure la position
    if (navigationType === 'POP') return;
    window.scrollTo(0, 0);
  }, [pathname, hash, navigationType]);

  return null;
}

export function AppContent() {
  const location = useLocation();
  const isCarteViewer = Boolean(
    location.pathname.match(/\/cartes\/\d+/) ||
    location.pathname.match(/\/carte\/\d+/)
  );

  const isChatPage = location.pathname === '/chat';

  const protectedElement = (element: React.ReactNode) => (
    <ProtectedRoute>{element}</ProtectedRoute>
  );

  if (isCarteViewer) {
    return (
      <>
        <ScrollToTop />
        <Routes>
          <Route path="/campaigns/:campaignId/cartes/:carteId" element={protectedElement(<CampaignCarteViewerPage />)} />
          <Route path="/campaigns/:campaignId/carte/:carteId" element={protectedElement(<CampaignCarteViewerPage />)} />
          <Route path="/cartes/:carteId" element={protectedElement(<CampaignCarteViewerPage />)} />
        </Routes>
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans selection:bg-indigo-100 selection:text-indigo-900">
      <ScrollToTop />
      <Navbar />

      <main
        className={`flex-1 max-w-7xl w-full mx-auto ${
          isChatPage ? 'px-0 py-0 sm:px-6 sm:py-8' : 'px-4 sm:px-6 py-8 pb-[100px]'
        }`}
      >
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Messagerie */}
          <Route
            path="/messagerie"
            element={
              <ProtectedRoute>
                <MessagesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/messagerie/view/:id"
            element={
              <ProtectedRoute>
                <MessagesPage />
              </ProtectedRoute>
            }
          />
          {/* Redirection ancienne URL /messages vers /messagerie */}
          <Route path="/messages" element={<MessagesRedirect />} />
          {/* Tchat */}
          <Route
            path="/chat"
            element={
              <ProtectedRoute>
                <ChatPage />
              </ProtectedRoute>
            }
          />
          {/* Paramètres (Profil, Notifications, Mot de passe) */}
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />

          {/* Administration (feature flipping, admins uniquement) */}
          <Route
            path="/administration"
            element={
              <ProtectedRoute>
                <AdministrationPage />
              </ProtectedRoute>
            }
          />

          {/* Profil public d'un membre */}
          <Route
            path="/users/:userId"
            element={
              <ProtectedRoute>
                <UserProfilePage />
              </ProtectedRoute>
            }
          />

          {/* Jouer */}
          <Route path="/my-campaigns" element={<MyCampaignsPage />} />
          <Route
            path="/campaigns/new"
            element={
              <ProtectedRoute>
                <CampaignFormPage mode="create" />
              </ProtectedRoute>
            }
          />
          <Route path="/create-campaign" element={<Navigate to="/campaigns/new" replace />} />
          <Route
            path="/campaigns/:campaignId/edit"
            element={
              <ProtectedRoute>
                <CampaignFormPage mode="edit" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/campaigns/:campaignId/settings"
            element={
              <ProtectedRoute>
                <CampaignFormPage mode="edit" />
              </ProtectedRoute>
            }
          />
          <Route path="/join-campaign" element={<JoinCampaignPage />} />
          <Route
            path="/members"
            element={
              <ProtectedRoute>
                <MembersPage />
              </ProtectedRoute>
            }
          />
          <Route path="/all-campaigns" element={<Navigate to="/join-campaign?filter=all" replace />} />
          <Route path="/campaigns" element={<Navigate to="/join-campaign?filter=all" replace />} />
          {/* Pages campagne : connexion requise */}
          <Route path="/campaigns/:campaignId" element={protectedElement(<CampaignForumPage />)} />
          <Route path="/campaign-forum/:campaignId" element={protectedElement(<CampaignForumPage />)} />
          <Route path="/campaigns/:campaignId/characters" element={protectedElement(<CampaignCharactersPage />)} />
          <Route path="/campaigns/:campaignId/gallery" element={protectedElement(<CampaignCharactersPage />)} />
          <Route
            path="/campaigns/:campaignId/notes"
            element={
              <ProtectedRoute>
                <CampaignNotesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/campaigns/:campaignId/note"
            element={
              <ProtectedRoute>
                <CampaignNotesPage />
              </ProtectedRoute>
            }
          />
          <Route path="/campaigns/:campaignId/cartes" element={protectedElement(<CampaignCartesPage />)} />
          <Route path="/campaigns/:campaignId/carte" element={<Navigate to={`/campaigns/${location.pathname.split('/')[2] || ''}/cartes`} replace />} />
          {/* Jeu de cartes (flag card-games) : la page protège elle-même la route directe */}
          <Route path="/campaigns/:campaignId/card-game" element={protectedElement(<CampaignCardGamePage />)} />

          {/* Feedback : pages réservées aux membres authentifiés */}
          <Route path="/feedback" element={protectedElement(<FeedbackListPage />)} />
          <Route path="/feedback/new" element={protectedElement(<FeedbackFormPage mode="create" />)} />
          <Route path="/feedback/:feedbackId" element={protectedElement(<FeedbackDetailPage />)} />
          <Route path="/feedback/:feedbackId/edit" element={protectedElement(<FeedbackFormPage mode="edit" />)} />

          {/* Forum & Topics : le forum général exige d'être connecté */}
          <Route
            path="/forum/0"
            element={
              <ProtectedRoute>
                <GeneralForumPage />
              </ProtectedRoute>
            }
          />
          <Route path="/forum/:campaignId" element={protectedElement(<CampaignForumPage />)} />
          <Route path="/forum/:campaignId/:topicId/page/:page" element={protectedElement(<TopicViewPage />)} />
          <Route path="/forum/:campaignId/:topicId" element={protectedElement(<TopicViewPage />)} />
          <Route path="/forum" element={<Navigate to="/forum/0" replace />} />

          {/* Short URL: /:campaignId/:topicId/page/:page */}
          <Route path="/:campaignId/:topicId/page/:page" element={protectedElement(<TopicViewPage />)} />
          <Route path="/:campaignId/:topicId" element={protectedElement(<TopicViewPage />)} />

          {/* Legacy forum & topic routes */}
          <Route path="/topics/:topicId" element={protectedElement(<TopicViewPage />)} />
          <Route path="/campaigns/:campaignId/topics/:topicId" element={protectedElement(<TopicViewPage />)} />
          <Route path="/campaigns/:campaignId" element={protectedElement(<CampaignForumPage />)} />
          <Route path="/campaign-forum/:campaignId" element={protectedElement(<CampaignForumPage />)} />

          {/* Aide */}
          <Route
            path="/help"
            element={
              <SectionPlaceholderPage
                title="Centre d'Aide & Documentation"
                category="Aide"
                description="Guides d'utilisation de la plateforme, syntaxe de mise en page, fonctionnement des dés et règles communautaires."
                icon={HelpCircle}
              />
            }
          />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <FeatureProvider>
        <PresenceProvider>
          <NotificationProvider>
            <AppContent />
            <PwaUpdateToast />
          </NotificationProvider>
        </PresenceProvider>
      </FeatureProvider>
    </AuthProvider>
  );
}
