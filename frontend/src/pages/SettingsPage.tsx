import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useFeatures } from '../contexts/FeatureContext';
import { authApi } from '../api/auth';
import { absencesApi } from '../api/absences';
import { User, UpdateProfileData, NotificationSettings } from '../types/auth';
import { Absence } from '../types/absence';
import { formatDateForInput, parseDateFromInput, formatDayDate } from '../utils/date';
import { WysiwygEditor } from '../components/WysiwygEditor';
import {
  User as UserIcon,
  Mail,
  Image as ImageIcon,
  Calendar,
  Check,
  ChevronLeft,
  Loader2,
  AlertCircle,
  Bell,
  Key,
  Settings,
  Upload,
  Link as LinkIcon,
  CalendarOff,
  Trash2,
  MessageCircle,
} from 'lucide-react';

// Types pour les onglets
type TabType = 'profile' | 'notifications' | 'password' | 'absences';

interface Tab {
  id: TabType;
  label: string;
  icon: React.ReactNode;
}

const tabs: Tab[] = [
  { id: 'profile', label: 'Profil', icon: <UserIcon className="w-4 h-4" /> },
  { id: 'absences', label: 'Absences', icon: <CalendarOff className="w-4 h-4" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" /> },
  { id: 'password', label: 'Mot de passe', icon: <Key className="w-4 h-4" /> },
];

// Interface pour les paramètres de notification
interface NotificationSetting {
  key: keyof NotificationSettings;
  label: string;
  description: string;
  icon: React.ReactNode;
  category: 'notification' | 'email';
}

const notificationCategories: NotificationSetting[] = [
  {
    key: 'notif_mp',
    label: 'Messages privés',
    description: 'Notifications pour les nouveaux messages privés sur le site',
    icon: <Mail className="w-4 h-4" />,
    category: 'notification',
  },
  {
    key: 'notif_inscription',
    label: 'Nouveaux participants',
    description: 'Notifications quand un joueur rejoint votre campagne',
    icon: <UserIcon className="w-4 h-4" />,
    category: 'notification',
  },
  {
    key: 'notif_perso',
    label: 'Personnages',
    description: 'Notifications liées à vos personnages',
    icon: <UserIcon className="w-4 h-4" />,
    category: 'notification',
  },
  {
    key: 'notif_message',
    label: 'Messages de campagne',
    description: 'Notifications pour les nouveaux messages dans vos campagnes',
    icon: <Mail className="w-4 h-4" />,
    category: 'notification',
  },
  {
    key: 'notif_chat',
    label: 'Messages tchat privés',
    description: 'Notifications pour les messages privés reçus sur le tchat',
    icon: <MessageCircle className="w-4 h-4" />,
    category: 'notification',
  },
];

const emailCategories: NotificationSetting[] = [
  {
    key: 'mail_mp',
    label: 'Messages privés',
    description: 'Emails pour les nouveaux messages privés',
    icon: <Mail className="w-4 h-4" />,
    category: 'email',
  },
  {
    key: 'mail_inscription',
    label: 'Nouveaux participants',
    description: 'Emails quand un joueur rejoint votre campagne',
    icon: <UserIcon className="w-4 h-4" />,
    category: 'email',
  },
  {
    key: 'mail_perso',
    label: 'Personnages',
    description: 'Emails liés à vos personnages',
    icon: <UserIcon className="w-4 h-4" />,
    category: 'email',
  },
  {
    key: 'mail_message',
    label: 'Messages de campagne',
    description: 'Emails pour les nouveaux messages dans vos campagnes',
    icon: <Mail className="w-4 h-4" />,
    category: 'email',
  },
  {
    key: 'mail_chat',
    label: 'Messages tchat privés',
    description: 'Emails pour les messages privés reçus sur le tchat',
    icon: <MessageCircle className="w-4 h-4" />,
    category: 'email',
  },
];

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user: currentUser, logout, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>('profile');
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Profile form state
  const [formData, setFormData] = useState<UpdateProfileData>({
    mail: '',
    avatar: '',
    description: '',
    birthDate: null,
    defaultEditor: 'wysiwyg',
  });

  // Avatar upload / url state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarMode, setAvatarMode] = useState<'url' | 'upload'>('url');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState<boolean>(false);
  const [avatarUploadError, setAvatarUploadError] = useState<string | null>(null);
  const [isDraggingAvatar, setIsDraggingAvatar] = useState<boolean>(false);

  // Notification settings state
  const [settings, setSettings] = useState<NotificationSettings>({
    notif_mp: 1,
    notif_inscription: 1,
    notif_perso: 1,
    notif_message: 1,
    notif_chat: 1,
    mail_mp: 1,
    mail_inscription: 0,
    mail_perso: 0,
    mail_message: 0,
    mail_chat: 0,
  });

  // Password form state
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  // Absences state
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [absenceForm, setAbsenceForm] = useState({
    beginDate: '',
    endDate: '',
    commentaire: '',
  });
  const [isLoadingAbsences, setIsLoadingAbsences] = useState<boolean>(false);
  const [isSubmittingAbsence, setIsSubmittingAbsence] = useState<boolean>(false);
  const [absenceError, setAbsenceError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab !== 'absences' || !currentUser) {
      return;
    }
    let cancelled = false;

    const loadAbsences = async () => {
      setIsLoadingAbsences(true);
      setAbsenceError(null);
      try {
        const result = await absencesApi.getMyAbsences();
        if (!cancelled) {
          setAbsences(result);
        }
      } catch (err: any) {
        if (!cancelled) {
          setAbsenceError(err.message || 'Erreur lors du chargement des absences.');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingAbsences(false);
        }
      }
    };

    loadAbsences();

    return () => {
      cancelled = true;
    };
  }, [activeTab, currentUser]);

  const handleAbsenceChange = (field: 'beginDate' | 'endDate' | 'commentaire', value: string) => {
    setAbsenceForm((prev) => ({ ...prev, [field]: value }));
    setAbsenceError(null);
  };

  const handleDeclareAbsence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!absenceForm.beginDate || !absenceForm.endDate) {
      setAbsenceError('Les dates de début et de fin sont obligatoires.');
      return;
    }
    if (!absenceForm.commentaire.trim()) {
      setAbsenceError('Le commentaire est obligatoire.');
      return;
    }
    if (absenceForm.endDate < absenceForm.beginDate) {
      setAbsenceError('La date de fin ne peut pas être antérieure à la date de début.');
      return;
    }

    setIsSubmittingAbsence(true);
    setAbsenceError(null);
    try {
      const created = await absencesApi.declareAbsence(absenceForm);
      setAbsences((prev) => [...prev, created].sort((a, b) => a.beginDate.localeCompare(b.beginDate)));
      setAbsenceForm({ beginDate: '', endDate: '', commentaire: '' });
      setSuccess('Absence déclarée avec succès.');
    } catch (err: any) {
      setAbsenceError(err.message || 'Erreur lors de la déclaration de l\'absence.');
    } finally {
      setIsSubmittingAbsence(false);
    }
  };

  const handleDeleteAbsence = async (absenceId: number) => {
    setAbsenceError(null);
    try {
      await absencesApi.deleteAbsence(absenceId);
      setAbsences((prev) => prev.filter((a) => a.id !== absenceId));
    } catch (err: any) {
      setAbsenceError(err.message || 'Erreur lors de la suppression de l\'absence.');
    }
  };

  useEffect(() => {
    if (!currentUser) {
      navigate('/login');
      return;
    }
    setUser(currentUser);
    setFormData({
      mail: currentUser.mail,
      avatar: currentUser.avatar,
      description: currentUser.description,
      birthDate: currentUser.birthDate || null,
      defaultEditor: currentUser.defaultEditor ?? 'wysiwyg',
    });
    setSettings({
      notif_mp: currentUser.notif_mp ?? 1,
      notif_inscription: currentUser.notif_inscription ?? 1,
      notif_perso: currentUser.notif_perso ?? 1,
      notif_message: currentUser.notif_message ?? 1,
      notif_chat: currentUser.notif_chat ?? 1,
      mail_mp: currentUser.mail_mp ?? 1,
      mail_inscription: currentUser.mail_inscription ?? 0,
      mail_perso: currentUser.mail_perso ?? 0,
      mail_message: currentUser.mail_message ?? 0,
      mail_chat: currentUser.mail_chat ?? 0,
    });
    setIsLoading(false);
  }, [currentUser, navigate]);

  // Synchroniser formData avec user quand on est sur l'onglet profile
  // Se déclenche quand activeTab change OU quand user change (après refreshUser)
  useEffect(() => {
    if (activeTab === 'profile' && user) {
      // console.log('Updating formData, user.birthDate:', user.birthDate);
      setFormData({
        mail: user.mail,
        avatar: user.avatar,
        description: user.description,
        birthDate: user.birthDate ?? null,
        defaultEditor: user.defaultEditor ?? 'wysiwyg',
      });
      setAvatarMode(user.avatar && user.avatar.startsWith('/files/') ? 'upload' : 'url');
    }
  }, [activeTab, user]);

  // Profile handlers
  const handleProfileChange = (field: keyof UpdateProfileData, value: string) => {
    if (field === 'defaultEditor') {
      setFormData((prev) => ({
        ...prev,
        defaultEditor: value === 'markdown' ? 'markdown' : 'wysiwyg',
      }));
    // Pour birthDate, convertir de YYYY-MM-DD à ISO string
    } else if (field === 'birthDate') {
      const parsedDate = parseDateFromInput(value);
      setFormData((prev) => ({
        ...prev,
        [field]: parsedDate,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        [field]: value,
      }));
    }
    setError(null);
    setSuccess(null);
  };

  const handleAvatarFileUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setAvatarUploadError('Le fichier doit être une image (PNG, JPG, WebP, GIF, SVG, AVIF).');
      return;
    }

    setIsUploadingAvatar(true);
    setAvatarUploadError(null);
    try {
      const res = await authApi.uploadAvatar(file);
      setFormData((prev) => ({ ...prev, avatar: res.url }));
      setError(null);
      setSuccess(null);
    } catch (err: any) {
      setAvatarUploadError(err.message || "Erreur lors du téléversement de l'image.");
    } finally {
      setIsUploadingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await handleAvatarFileUpload(file);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      const dataToSend: UpdateProfileData = {};
      if (formData.mail !== user?.mail) dataToSend.mail = formData.mail;
      if (formData.avatar !== user?.avatar) dataToSend.avatar = formData.avatar;
      if (formData.description !== user?.description) dataToSend.description = formData.description;
      if (formData.birthDate !== user?.birthDate) dataToSend.birthDate = formData.birthDate;
      if ((formData.defaultEditor ?? 'wysiwyg') !== (user?.defaultEditor ?? 'wysiwyg')) {
        dataToSend.defaultEditor = formData.defaultEditor;
      }

      if (Object.keys(dataToSend).length === 0) {
        setSuccess('Aucune modification détectée');
        setIsSubmitting(false);
        return;
      }

      const result = await authApi.updateProfile(dataToSend);
      await refreshUser();
      setSuccess('Profil mis à jour avec succès !');
      setUser(result.user);
    } catch (err) {
      setError((err as Error).message || 'Erreur lors de la mise à jour du profil');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Notification settings handlers
  const toggleSetting = (key: keyof NotificationSettings) => {
    setSettings((prev) => ({
      ...prev,
      [key]: prev[key] === 1 ? 0 : 1,
    }));
    setError(null);
    setSuccess(null);
  };

  const handleNotificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      const result = await authApi.updateNotificationSettings(settings);
      await refreshUser();
      setUser(result.user);
      setSuccess('Paramètres de notification mis à jour avec succès !');
    } catch (err) {
      setError((err as Error).message || 'Erreur lors de la mise à jour des paramètres');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Password handlers
  const handlePasswordChange = (field: string, value: string) => {
    setPasswordData((prev) => ({
      ...prev,
      [field]: value,
    }));
    setError(null);
    setSuccess(null);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setError('Les mots de passe ne correspondent pas');
      setIsSubmitting(false);
      return;
    }

    try {
      await authApi.updatePassword({
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });
      setSuccess('Mot de passe mis à jour avec succès !');
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setError((err as Error).message || 'Erreur lors de la mise à jour du mot de passe');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50">
        <div className="flex items-center gap-2 text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Chargement...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50">
        <div className="text-center">
          <p className="text-slate-600 mb-4">Veuillez vous connecter pour accéder à cette page</p>
          <button
            onClick={() => navigate('/login')}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition"
          >
            Se connecter
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-slate-600 hover:text-slate-900 transition"
          >
            <ChevronLeft className="w-5 h-5" />
            <span className="font-medium">Retour</span>
          </button>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-indigo-600" />
            <h1 className="text-xl font-bold text-slate-900">Paramètres</h1>
          </div>
          <div className="w-10" />
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Error/Success Messages */}
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-red-700">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        {success && (
          <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-emerald-700">
            <Check className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{success}</span>
          </div>
        )}

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Tab Navigation */}
          <div className="border-b border-slate-200 px-6">
            <nav className="flex gap-1">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-4 text-sm font-medium transition ${
                    activeTab === tab.id
                      ? 'text-indigo-600 border-b-2 border-indigo-600 bg-indigo-50/50'
                      : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* Tab Content */}
          <div className="p-6">
            {activeTab === 'profile' && (
              <ProfileTab
                user={user}
                formData={formData}
                isSubmitting={isSubmitting}
                onChange={handleProfileChange}
                onSubmit={handleProfileSubmit}
                avatarMode={avatarMode}
                onAvatarModeChange={(mode) => {
                  setAvatarMode(mode);
                  setAvatarUploadError(null);
                }}
                onAvatarFileUpload={handleAvatarFileUpload}
                onAvatarFileChange={handleAvatarFileChange}
                isUploadingAvatar={isUploadingAvatar}
                avatarUploadError={avatarUploadError}
                isDraggingAvatar={isDraggingAvatar}
                onDraggingAvatarChange={setIsDraggingAvatar}
              />
            )}

            {activeTab === 'notifications' && (
              <NotificationsTab
                settings={settings}
                isSubmitting={isSubmitting}
                onToggle={toggleSetting}
                onSubmit={handleNotificationSubmit}
              />
            )}

            {activeTab === 'absences' && (
              <AbsencesTab
                absences={absences}
                formData={absenceForm}
                isLoading={isLoadingAbsences}
                isSubmitting={isSubmittingAbsence}
                error={absenceError}
                onChange={handleAbsenceChange}
                onSubmit={handleDeclareAbsence}
                onDelete={handleDeleteAbsence}
              />
            )}

            {activeTab === 'password' && (
              <PasswordTab
                passwordData={passwordData}
                isSubmitting={isSubmitting}
                onChange={handlePasswordChange}
                onSubmit={handlePasswordSubmit}
              />
            )}
          </div>
        </div>

        {/* Logout Button */}
        <div className="max-w-4xl mx-auto mt-8 text-center">
          <button
            onClick={() => {
              logout();
              navigate('/login');
            }}
            className="px-4 py-2 text-red-600 hover:text-red-700 font-medium transition"
          >
            Se déconnecter
          </button>
        </div>
      </div>
    </div>
  );
};

// Profile Tab Component
interface ProfileTabProps {
  user: User;
  formData: UpdateProfileData;
  isSubmitting: boolean;
  onChange: (field: keyof UpdateProfileData, value: string) => void;
  onSubmit: (e: React.FormEvent) => Promise<void>;
  avatarMode: 'url' | 'upload';
  onAvatarModeChange: (mode: 'url' | 'upload') => void;
  onAvatarFileUpload: (file: File) => Promise<void>;
  onAvatarFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  isUploadingAvatar: boolean;
  avatarUploadError: string | null;
  isDraggingAvatar: boolean;
  onDraggingAvatarChange: (dragging: boolean) => void;
}

const ProfileTab: React.FC<ProfileTabProps> = ({
  user,
  formData,
  isSubmitting,
  onChange,
  onSubmit,
  avatarMode,
  onAvatarModeChange,
  onAvatarFileUpload,
  onAvatarFileChange,
  isUploadingAvatar,
  avatarUploadError,
  isDraggingAvatar,
  onDraggingAvatarChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { isFeatureEnabled } = useFeatures();
  const isMarkdownEditorEnabled = isFeatureEnabled('markdown-editor');

  return (
  <form onSubmit={onSubmit} className="space-y-6">
    {/* Profile Header */}
    <div className="bg-slate-50 px-6 py-4 rounded-xl border border-slate-200 mb-6">
      <div className="flex items-center gap-4">
        {user.avatar ? (
          <img
            src={user.avatar}
            alt={user.username}
            className="w-16 h-16 rounded-full object-cover border-2 border-white shadow-sm"
          />
        ) : (
          <div className="w-16 h-16 rounded-full bg-indigo-100 flex items-center justify-center">
            <UserIcon className="w-8 h-8 text-indigo-600" />
          </div>
        )}
        <div>
          <h2 className="text-xl font-bold text-slate-900">{user.username}</h2>
          <p className="text-sm text-slate-500">{user.titre}</p>
        </div>
      </div>
    </div>

    {/* Email */}
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-2 flex items-center gap-2">
        <Mail className="w-4 h-4" />
        Adresse email
      </label>
      <input
        type="email"
        value={formData.mail}
        onChange={(e) => onChange('mail', e.target.value)}
        placeholder="Entrez votre adresse email"
        className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition"
      />
    </div>

    {/* Avatar (URL ou Upload) */}
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <ImageIcon className="w-4 h-4" />
          Avatar
        </label>
        <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
          <button
            type="button"
            onClick={() => onAvatarModeChange('upload')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
              avatarMode === 'upload'
                ? 'bg-white text-indigo-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3 h-3" />
            <span>Uploader (Drag & Drop)</span>
          </button>
          <button
            type="button"
            onClick={() => onAvatarModeChange('url')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
              avatarMode === 'url'
                ? 'bg-white text-indigo-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LinkIcon className="w-3 h-3" />
            <span>URL Web</span>
          </button>
        </div>
      </div>

      {avatarMode === 'url' ? (
        <input
          type="url"
          value={formData.avatar}
          onChange={(e) => onChange('avatar', e.target.value)}
          placeholder="https://exemple.com/avatar.png"
          className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition"
        />
      ) : (
        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png, image/jpeg, image/jpg, image/webp, image/gif, image/svg+xml, image/avif"
            onChange={onAvatarFileChange}
            className="hidden"
            id="user-avatar-file-input"
          />

          <div
            data-testid="avatar-dropzone"
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDraggingAvatarChange(true);
            }}
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDraggingAvatarChange(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDraggingAvatarChange(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDraggingAvatarChange(false);
              const file = e.dataTransfer.files?.[0];
              if (file) onAvatarFileUpload(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition flex flex-col items-center justify-center gap-1.5 ${
              isDraggingAvatar
                ? 'border-indigo-600 bg-indigo-50/70 scale-[1.01]'
                : formData.avatar
                ? 'border-emerald-300 bg-emerald-50/20 hover:bg-emerald-50/40'
                : 'border-slate-300 hover:border-indigo-400 bg-slate-50/50 hover:bg-indigo-50/20'
            }`}
          >
            {isUploadingAvatar ? (
              <div className="flex items-center gap-2 text-indigo-700 text-xs font-semibold py-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Téléversement de l'avatar en cours...</span>
              </div>
            ) : formData.avatar ? (
              <div className="flex items-center justify-between w-full px-2 gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-xs font-medium text-slate-700 truncate font-mono">
                    {formData.avatar}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-indigo-600 font-semibold hover:underline">
                    Changer l'image
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChange('avatar', '');
                    }}
                    className="text-xs text-rose-600 hover:text-rose-800 font-medium p-1 cursor-pointer"
                    title="Supprimer l'avatar"
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5 py-2">
                <Upload className="w-5 h-5 text-indigo-500" />
                <span className="text-xs font-medium text-slate-600">
                  Glissez-déposez une image ici ou cliquez pour parcourir
                </span>
                <span className="text-[11px] text-slate-400">
                  PNG, JPG, WebP, GIF, SVG, AVIF - 10 Mo maximum
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {avatarUploadError && (
        <div className="mt-2 flex items-center gap-2 text-red-600 text-xs">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{avatarUploadError}</span>
        </div>
      )}

      {formData.avatar && (
        <div className="mt-2">
          <img
            src={formData.avatar}
            alt="Aperçu"
            className="w-24 h-24 rounded-xl object-cover border border-slate-200"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              target.style.display = 'none';
            }}
          />
        </div>
      )}
    </div>

    {/* Éditeur utilisé par défaut pour les messages du forum */}
    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
      <label htmlFor="profile-default-editor" className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-2">
        <Settings className="w-4 h-4" />
        Éditeur des messages par défaut
      </label>
      <select
        id="profile-default-editor"
        data-testid="profile-default-editor"
        value={formData.defaultEditor ?? 'wysiwyg'}
        onChange={(e) => onChange('defaultEditor', e.target.value)}
        disabled={!isMarkdownEditorEnabled}
        className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition disabled:opacity-60"
      >
        <option value="wysiwyg">Classique (mise en forme visuelle)</option>
        <option value="markdown">Tiptap (raccourcis Markdown, HTML enregistré)</option>
      </select>
      <p className="mt-2 text-xs text-slate-500">
        {isMarkdownEditorEnabled
          ? 'Ce choix s’applique aux nouvelles réponses. Chaque message permet ensuite de changer de mode.'
          : 'L’éditeur Tiptap est désactivé sur cette instance. Un administrateur peut activer le feature flag « markdown-editor ».'}
      </p>
    </div>

    {/* Description (Wysiwyg) */}
    <div>
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-2">
        <UserIcon className="w-4 h-4" />
        Description
      </label>
      <WysiwygEditor
        value={formData.description || ''}
        onChange={(val) => onChange('description', val)}
        placeholder="Décrivez-vous en quelques mots..."
        minHeight="180px"
        onUploadImage={async (file) => {
          const res = await authApi.uploadAvatar(file);
          return res.url;
        }}
      />
    </div>

    {/* Birth Date */}
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-2 flex items-center gap-2">
        <Calendar className="w-4 h-4" />
        Date de naissance
      </label>
      <input
        type="date"
        value={formData.birthDate ? formatDateForInput(formData.birthDate) : ''}
        onChange={(e) => onChange('birthDate', e.target.value)}
        className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition"
      />
    </div>

    {/* Submit Button */}
    <button
      type="submit"
      disabled={isSubmitting}
      className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-xl flex items-center justify-center gap-2 transition shadow-sm"
    >
      {isSubmitting ? (
        <>
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Mise à jour en cours...</span>
        </>
      ) : (
        <>
          <Check className="w-5 h-5" />
          <span>Enregistrer les modifications</span>
        </>
      )}
    </button>
  </form>
  );
};

// Notifications Tab Component
interface NotificationsTabProps {
  settings: NotificationSettings;
  isSubmitting: boolean;
  onToggle: (key: keyof NotificationSettings) => void;
  onSubmit: (e: React.FormEvent) => Promise<void>;
}

const NotificationsTab: React.FC<NotificationsTabProps> = ({ settings, isSubmitting, onToggle, onSubmit }) => (
  <form onSubmit={onSubmit} className="space-y-8">
    {/* Notifications Section */}
    <div>
      <div className="flex items-center gap-2 mb-4">
        <Bell className="w-5 h-5 text-indigo-600" />
        <h2 className="text-lg font-bold text-slate-900">Notifications sur le site</h2>
      </div>
      <p className="text-sm text-slate-500 mb-6">
        Activez ou désactivez les notifications qui apparaissent dans votre barre de notifications sur le site.
      </p>
      
      <div className="space-y-4">
        {notificationCategories.map((setting) => (
          <div
            key={`notif-${setting.key}`}
            className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center">
                {setting.icon}
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">{setting.label}</h3>
                <p className="text-sm text-slate-500">{setting.description}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggle(setting.key as keyof NotificationSettings)}
              className={`relative inline-flex items-center h-6 rounded-full w-12 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 ${
                settings[setting.key as keyof NotificationSettings] === 1
                  ? 'bg-indigo-600'
                  : 'bg-slate-200'
              }`}
              role="switch"
              aria-checked={settings[setting.key as keyof NotificationSettings] === 1}
            >
              <span
                className={`inline-block w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                  settings[setting.key as keyof NotificationSettings] === 1
                    ? 'translate-x-6'
                    : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        ))}
      </div>
    </div>

    {/* Email Section */}
    <div className="pt-4 border-t border-slate-200">
      <div className="flex items-center gap-2 mb-4">
        <Mail className="w-5 h-5 text-indigo-600" />
        <h2 className="text-lg font-bold text-slate-900">Notifications par email</h2>
      </div>
      <p className="text-sm text-slate-500 mb-6">
        Activez ou désactivez les notifications envoyées par email.
      </p>
      
      <div className="space-y-4">
        {emailCategories.map((setting) => (
          <div
            key={`mail-${setting.key}`}
            className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center">
                {setting.icon}
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">{setting.label}</h3>
                <p className="text-sm text-slate-500">{setting.description}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggle(setting.key as keyof NotificationSettings)}
              className={`relative inline-flex items-center h-6 rounded-full w-12 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 ${
                settings[setting.key as keyof NotificationSettings] === 1
                  ? 'bg-indigo-600'
                  : 'bg-slate-200'
              }`}
              role="switch"
              aria-checked={settings[setting.key as keyof NotificationSettings] === 1}
            >
              <span
                className={`inline-block w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                  settings[setting.key as keyof NotificationSettings] === 1
                    ? 'translate-x-6'
                    : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        ))}
      </div>
    </div>

    {/* Submit Button */}
    <button
      type="submit"
      disabled={isSubmitting}
      className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-xl flex items-center justify-center gap-2 transition shadow-sm"
    >
      {isSubmitting ? (
        <>
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Sauvegarde en cours...</span>
        </>
      ) : (
        <>
          <Check className="w-5 h-5" />
          <span>Enregistrer les paramètres</span>
        </>
      )}
    </button>
  </form>
);

// Password Tab Component
interface PasswordTabProps {
  passwordData: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  };
  isSubmitting: boolean;
  onChange: (field: string, value: string) => void;
  onSubmit: (e: React.FormEvent) => Promise<void>;
}

const PasswordTab: React.FC<PasswordTabProps> = ({ passwordData, isSubmitting, onChange, onSubmit }) => (
  <form onSubmit={onSubmit} className="space-y-6">
    <div className="bg-slate-50 px-6 py-4 rounded-xl border border-slate-200 mb-6">
      <div className="flex items-center gap-2">
        <Key className="w-5 h-5 text-indigo-600" />
        <h2 className="text-lg font-bold text-slate-900">Changer le mot de passe</h2>
      </div>
      <p className="text-sm text-slate-500 mt-1">
        Pour des raisons de sécurité, vous devrez vous reconnecter après avoir changé votre mot de passe.
      </p>
    </div>

    {/* Current Password */}
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-2 flex items-center gap-2">
        <Key className="w-4 h-4" />
        Mot de passe actuel
      </label>
      <input
        type="password"
        value={passwordData.currentPassword}
        onChange={(e) => onChange('currentPassword', e.target.value)}
        placeholder="Entrez votre mot de passe actuel"
        required
        className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition"
      />
    </div>

    {/* New Password */}
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-2 flex items-center gap-2">
        <Key className="w-4 h-4" />
        Nouveau mot de passe
      </label>
      <input
        type="password"
        value={passwordData.newPassword}
        onChange={(e) => onChange('newPassword', e.target.value)}
        placeholder="Entrez votre nouveau mot de passe (min 3 caractères)"
        minLength={3}
        required
        className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition"
      />
    </div>

    {/* Confirm Password */}
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-2 flex items-center gap-2">
        <Key className="w-4 h-4" />
        Confirmer le nouveau mot de passe
      </label>
      <input
        type="password"
        value={passwordData.confirmPassword}
        onChange={(e) => onChange('confirmPassword', e.target.value)}
        placeholder="Confirmez votre nouveau mot de passe"
        required
        className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition"
      />
    </div>

    {/* Submit Button */}
    <button
      type="submit"
      disabled={isSubmitting}
      className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-xl flex items-center justify-center gap-2 transition shadow-sm"
    >
      {isSubmitting ? (
        <>
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Changement en cours...</span>
        </>
      ) : (
        <>
          <Check className="w-5 h-5" />
          <span>Changer le mot de passe</span>
        </>
      )}
    </button>
  </form>
);

// Absences Tab Component
interface AbsencesTabProps {
  absences: Absence[];
  formData: { beginDate: string; endDate: string; commentaire: string };
  isLoading: boolean;
  isSubmitting: boolean;
  error: string | null;
  onChange: (field: 'beginDate' | 'endDate' | 'commentaire', value: string) => void;
  onSubmit: (e: React.FormEvent) => Promise<void>;
  onDelete: (absenceId: number) => Promise<void>;
}

const formatAbsenceDate = (value: string): string => formatDayDate(value, value);

const AbsencesTab: React.FC<AbsencesTabProps> = ({
  absences,
  formData,
  isLoading,
  isSubmitting,
  error,
  onChange,
  onSubmit,
  onDelete,
}) => (
  <div className="space-y-8">
    {/* Formulaire de déclaration */}
    <section>
      <h3 className="text-base font-bold text-slate-800 mb-1">Déclarer une absence</h3>
      <p className="text-xs text-slate-500 mb-4">
        Informez vos Maîtres du Jeu de vos périodes d'absence. Ils seront notifiés sur la page de leur campagne.
      </p>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-red-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span className="text-sm">{error}</span>
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="absence-begin-date" className="block text-xs font-medium text-slate-600 mb-1.5">
              Date de début
            </label>
            <input
              id="absence-begin-date"
              type="date"
              value={formData.beginDate}
              onChange={(e) => onChange('beginDate', e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>
          <div>
            <label htmlFor="absence-end-date" className="block text-xs font-medium text-slate-600 mb-1.5">
              Date de fin
            </label>
            <input
              id="absence-end-date"
              type="date"
              value={formData.endDate}
              onChange={(e) => onChange('endDate', e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>
        </div>

        <div>
          <label htmlFor="absence-commentaire" className="block text-xs font-medium text-slate-600 mb-1.5">
            Commentaire
          </label>
          <input
            id="absence-commentaire"
            type="text"
            maxLength={200}
            placeholder="Raison de l'absence (200 caractères max)"
            value={formData.commentaire}
            onChange={(e) => onChange('commentaire', e.target.value)}
            className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-xl flex items-center gap-2 transition shadow-sm"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Déclaration en cours...</span>
            </>
          ) : (
            <>
              <CalendarOff className="w-4 h-4" />
              <span>Déclarer l'absence</span>
            </>
          )}
        </button>
      </form>
    </section>

    {/* Liste des absences */}
    <section>
      <h3 className="text-base font-bold text-slate-800 mb-4">Mes absences</h3>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
        </div>
      ) : absences.length === 0 ? (
        <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
          Vous n'avez déclaré aucune absence.
        </div>
      ) : (
        <ul className="space-y-3" data-testid="absences-list">
          {absences.map((absence) => (
            <li
              key={absence.id}
              className="flex items-start justify-between gap-4 p-4 border border-slate-200 rounded-xl bg-slate-50"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800">
                  Du {formatAbsenceDate(absence.beginDate)} au {formatAbsenceDate(absence.endDate)}
                </p>
                <p className="text-xs text-slate-600 mt-1">{absence.commentaire}</p>
              </div>
              <button
                type="button"
                onClick={() => onDelete(absence.id)}
                className="flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 hover:text-white hover:bg-red-600 border border-red-200 rounded-lg transition"
                title="Supprimer cette absence"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Supprimer</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  </div>
);
