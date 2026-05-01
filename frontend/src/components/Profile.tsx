import React, { useState, useEffect, useRef, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext.js';
import { usersApi } from '../lib/api/users.api.js';
import { paymentApi, type PaymentRecord } from '../lib/api/payment.api.js';
import { API_BASE_URL } from '../lib/config';
import { UserRatings } from './UserRatings.js';
import {
  MapPin,
  Star,
  User,
  Camera,
  Edit,
  Save,
  X,
  Shield,
  Lock,
  Mail,
  Phone,
  Wallet,
  Plus,
  CreditCard,
  Trash2,
  Bell,
  Settings,
  Loader2,
} from 'lucide-react';
import { Card } from './ui/card.js';
import { Button } from './ui/button.js';
import { Label } from './ui/label.js';
import { Input } from './ui/input.js';
import { Navbar } from './Navbar';
import { PageHeader } from './PageHeader';

function resolveMediaUrl(url?: string | null): string {
  if (!url) {
    return 'https://ui-avatars.com/api/?name=Utilisateur';
  }

  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('blob:') ||
    url.startsWith('data:')
  ) {
    return url;
  }

  const apiBaseUrl = API_BASE_URL;
  const backendOrigin = apiBaseUrl.replace(/\/api\/v1\/?$/, '');

  return `${backendOrigin}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function Profile() {
  const { user, setUser, updateUser } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const [editedUser, setEditedUser] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    bio: user?.bio || '',
  });

  const [activeTab, setActiveTab] = useState<
    'info' | 'payment' | 'ratings' | 'settings'
  >('info');

  const [paymentHistory, setPaymentHistory] = useState<PaymentRecord[]>([]);
  const [paymentHistoryLoading, setPaymentHistoryLoading] = useState(false);

  const [statsData, setStatsData] = useState({
    completedTripsCount: 0,
    monthlyEarnings: 0,
    monthlySaved: 0,
    co2Avoided: 0,
  });

  const [preferences, setPreferences] = useState({
    notifications: {
      booking: true,
      messages: true,
      reminders: true,
      promotions: false,
    },
    privacy: {
      profilePublic: true,
      showPhone: false,
      rideHistory: false,
    },
  });

  const [savedCards, setSavedCards] = useState([
    { id: '1', last4: '4242', brand: 'Visa', expiry: '12/25' },
    { id: '2', last4: '5555', brand: 'Mastercard', expiry: '08/26' },
  ]);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isPasswordEditing, setIsPasswordEditing] = useState(false);

  useEffect(() => {
    setEditedUser({
      name: user?.name || '',
      email: user?.email || '',
      phone: user?.phone || '',
      bio: user?.bio || '',
    });
  }, [user]);

  useEffect(() => {
    if (
      activeTab === 'payment' &&
      paymentHistory.length === 0 &&
      !paymentHistoryLoading
    ) {
      void loadPaymentHistory();
    }
  }, [activeTab, paymentHistory.length, paymentHistoryLoading]);

  useEffect(() => {
    void loadStats();
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreview?.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  const loadStats = async () => {
    try {
      const stats = await usersApi.getStats();
      setStatsData(stats);
    } catch (error) {
      console.error('Erreur lors du chargement des statistiques:', error);
    }
  };

  const loadPaymentHistory = async () => {
    try {
      setPaymentHistoryLoading(true);
      const history = await paymentApi.getMineHistory();
      setPaymentHistory(history);
    } catch (error) {
      console.error(
        "Erreur lors du chargement de l'historique des paiements:",
        error,
      );
      setPaymentHistory([]);
    } finally {
      setPaymentHistoryLoading(false);
    }
  };

  const formatAmount = (amountInCents: number) =>
    new Intl.NumberFormat('fr-CA', {
      style: 'currency',
      currency: 'CAD',
    }).format(amountInCents / 100);

  const paymentToneClass: Record<PaymentRecord['displayStatusTone'], string> = {
    success: 'text-green-600',
    warning: 'text-yellow-600',
    danger: 'text-red-600',
    info: 'text-blue-600',
    muted: 'text-muted-foreground',
  };

  const handlePreferenceChange = async (
    category: 'notifications' | 'privacy',
    key: string,
    value: boolean,
  ) => {
    const previousPreferences = preferences;
    const nextPreferences = {
      ...preferences,
      [category]: {
        ...preferences[category],
        [key]: value,
      },
    };

    setPreferences(nextPreferences);

    try {
      await usersApi.updatePreferences(nextPreferences);
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Erreur lors de la sauvegarde des préférences';
      toast.error(errorMessage);
      setPreferences(previousPreferences);
    }
  };

  const handleSave = async () => {
    const normalizedName = editedUser.name.trim();
    const nameParts = normalizedName.split(/\s+/).filter(Boolean);
    const firstName = nameParts[0] ?? '';
    const lastName = nameParts.slice(1).join(' ');
    const hasNameChanged = normalizedName !== (user?.name || '').trim();

    const payload = {
      phone: editedUser.phone,
      bio: editedUser.bio,
      ...(hasNameChanged ? { firstName, lastName: lastName || undefined } : {}),
    };

    try {
      await updateUser(payload);
      setIsEditing(false);
      toast.success('Profil mis à jour avec succès');
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Erreur lors de la mise à jour du profil';
      toast.error(errorMessage);
    }
  };

  const handleCancel = () => {
    setEditedUser({
      name: user?.name || '',
      email: user?.email || '',
      phone: user?.phone || '',
      bio: user?.bio || '',
    });
    setIsEditing(false);
  };

  const handleDeleteCard = (id: string) => {
    setSavedCards(savedCards.filter((card) => card.id !== id));
    toast.success('Carte supprimée');
  };

  const handleDeactivateAccount = async () => {
    const confirmed = window.confirm(
      'Êtes-vous sûr de vouloir désactiver votre compte ? Cette action peut être annulée.',
    );
    if (!confirmed) return;

    try {
      await usersApi.deactivateMe();
      toast.success('Votre compte a été désactivé avec succès');
      setTimeout(() => {
        navigate('/');
      }, 1500);
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Erreur lors de la désactivation du compte';
      toast.error(errorMessage);
    }
  };

  const handleDeleteAccount = async () => {
    const confirmed = window.confirm(
      'Êtes-vous absolument sûr ? Cette action est irréversible et supprimera définitivement votre compte.',
    );
    if (!confirmed) return;

    const password = window.prompt(
      'Veuillez entrer votre mot de passe pour confirmer :',
    );
    if (!password) return;

    try {
      await usersApi.deleteMe(password);
      toast.success('Votre compte a été supprimé avec succès');
      setUser(null);
      setTimeout(() => {
        navigate('/');
      }, 1500);
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Erreur lors de la suppression du compte';
      toast.error(errorMessage);
    }
  };

  const handlePasswordChange = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    const currentPassword = passwordForm.currentPassword.trim();
    const newPassword = passwordForm.newPassword.trim();
    const confirmPassword = passwordForm.confirmPassword.trim();

    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error('Veuillez remplir tous les champs du mot de passe');
      return;
    }

    if (newPassword.length < 8) {
      toast.error('Le nouveau mot de passe doit contenir au moins 8 caracteres');
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error('La confirmation du mot de passe ne correspond pas');
      return;
    }

    try {
      setIsUpdatingPassword(true);
      const response = await usersApi.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      toast.success(response.message || 'Mot de passe modifie');
      setPasswordForm({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
      setIsPasswordEditing(false);
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Erreur lors du changement de mot de passe';
      toast.error(errorMessage);
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleProfileImageButtonClick = () => {
    if (isUploadingImage) return;
    fileInputRef.current?.click();
  };

  const handleProfileImageChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file || !user) return;

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const maxSize = 5 * 1024 * 1024;

    if (!allowedTypes.includes(file.type)) {
      toast.error('Format invalide. Utilisez JPEG, PNG, WebP ou GIF.');
      event.target.value = '';
      return;
    }

    if (file.size > maxSize) {
      toast.error('Le fichier dépasse la taille maximale de 5MB.');
      event.target.value = '';
      return;
    }

    const previewUrl = URL.createObjectURL(file);

    if (imagePreview?.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreview);
    }

    setImagePreview(previewUrl);
    setIsUploadingImage(true);

    try {
      const { profileImageUrl } = await usersApi.uploadProfileImage(file);
      const absoluteImageUrl = resolveMediaUrl(profileImageUrl);

      setUser({
        ...user,
        image: absoluteImageUrl,
      });

      setImagePreview(absoluteImageUrl);
      URL.revokeObjectURL(previewUrl);
      toast.success('Photo de profil mise à jour avec succès');
    } catch (error) {
      setImagePreview(null);
      URL.revokeObjectURL(previewUrl);

      const errorMessage =
        error instanceof Error
          ? error.message
          : "Erreur lors de l'upload de la photo";
      toast.error(errorMessage);
    } finally {
      setIsUploadingImage(false);
      event.target.value = '';
    }
  };

  const stats = [
    {
      label: 'Trajets effectués',
      value: statsData.completedTripsCount.toString(),
      icon: MapPin,
    },
      { label: 'Note moyenne', value: '5', icon: Star },
    {
      label: 'Membre depuis',
      value: user?.createdAt
        ? new Date(user.createdAt).toLocaleDateString('fr-FR', {
          month: 'short',
          year: 'numeric',
        })
        : 'N/A',
      icon: User,
    },
  ];

  const profileImageSrc = imagePreview || resolveMediaUrl(user?.image);

  return (
    <div className="min-h-screen bg-background">
      <Navbar onPublishRide={() => {}} />
      <div className="max-w-5xl mx-auto px-4 py-6 sm:py-8">
        <PageHeader
          title="Mon profil"
          subtitle="Gerez vos informations personnelles et preferences"
        />
        <div className="mb-6 sm:mb-8">
          <h1 className="text-foreground mb-2">Mon Profil</h1>
          <p className="text-muted-foreground">
            Gérez vos informations personnelles et préférences
          </p>
        </div>

        <Card className="p-6 sm:p-8 mb-6 bg-gradient-to-br from-green-50 to-white dark:from-green-950/20 dark:to-card border-border">
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="relative group">
              <img
                src={profileImageSrc}
                alt={user?.name || 'Photo de profil'}
                className="w-24 h-24 sm:w-32 sm:h-32 rounded-full object-cover border-4 border-white dark:border-gray-800 shadow-lg"
              />

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                title="Changer la photo de profil"
                aria-label="Changer la photo de profil"
                onChange={handleProfileImageChange}
              />

              <button
                type="button"
                aria-label="Changer la photo de profil"
                onClick={handleProfileImageButtonClick}
                disabled={isUploadingImage}
                className="absolute bottom-0 right-0 w-10 h-10 bg-green-600 rounded-full flex items-center justify-center text-white shadow-lg hover:bg-green-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isUploadingImage ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Camera className="w-5 h-5" />
                )}
              </button>
            </div>

            <div className="flex-1 text-center sm:text-left">
              <h2 className="text-2xl text-foreground font-medium mb-1">
                {user?.name}
              </h2>
              <p className="text-muted-foreground mb-4">{user?.email}</p>
              <div className="flex flex-wrap gap-3 justify-center sm:justify-start">
                {stats.map((stat) => (
                  <div
                    key={stat.label}
                    className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700"
                  >
                    <stat.icon className="w-4 h-4 text-green-600" />
                    <div>
                      <p className="text-sm text-foreground font-medium">
                        {stat.value}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {stat.label}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {!isEditing && (
              <Button
                onClick={() => setIsEditing(true)}
                className="bg-green-600 hover:bg-green-700"
              >
                <Edit className="w-4 h-4 mr-2" />
                Modifier
              </Button>
            )}
          </div>
        </Card>

        <div className="flex gap-2 mb-6 overflow-x-auto">
          <button
            onClick={() => setActiveTab('info')}
            className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
              activeTab === 'info'
                ? 'bg-green-600 text-white'
                : 'bg-card text-foreground hover:bg-muted'
            }`}
          >
            <User className="w-4 h-4 inline mr-2" />
            Informations
          </button>
          <button
            onClick={() => setActiveTab('payment')}
            className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
              activeTab === 'payment'
                ? 'bg-green-600 text-white'
                : 'bg-card text-foreground hover:bg-muted'
            }`}
          >
            <CreditCard className="w-4 h-4 inline mr-2" />
            Paiement
          </button>
          <button
            onClick={() => setActiveTab('ratings')}
            className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
              activeTab === 'ratings'
                ? 'bg-green-600 text-white'
                : 'bg-card text-foreground hover:bg-muted'
            }`}
          >
            <Star className="w-4 h-4 inline mr-2" />
            Évaluations
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
              activeTab === 'settings'
                ? 'bg-green-600 text-white'
                : 'bg-card text-foreground hover:bg-muted'
            }`}
          >
            <Settings className="w-4 h-4 inline mr-2" />
            Paramètres
          </button>
        </div>

        {activeTab === 'info' && (
          <div className="space-y-6">
            <Card className="p-6 border-border">
              <h3 className="text-foreground mb-4 flex items-center gap-2">
                <User className="w-5 h-5 text-green-600" />
                Informations personnelles
              </h3>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="name" className="text-foreground mb-2 block">
                    Nom complet
                  </Label>
                  <Input
                    id="name"
                    value={editedUser.name}
                    onChange={(e) =>
                      setEditedUser({ ...editedUser, name: e.target.value })
                    }
                    disabled={!isEditing}
                    className="bg-background"
                  />
                </div>

                <div>
                  <Label htmlFor="email" className="text-foreground mb-2 block">
                    Adresse email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={editedUser.email}
                    onChange={(e) =>
                      setEditedUser({ ...editedUser, email: e.target.value })
                    }
                    disabled={!isEditing}
                    className="bg-background"
                  />
                </div>

                <div>
                  <Label htmlFor="phone" className="text-foreground mb-2 block">
                    Numéro de téléphone
                  </Label>
                  <Input
                    id="phone"
                    type="tel"
                    value={editedUser.phone}
                    onChange={(e) =>
                      setEditedUser({ ...editedUser, phone: e.target.value })
                    }
                    disabled={!isEditing}
                    placeholder="(613) 555-0123"
                    className="bg-background"
                  />
                </div>

                <div>
                  <Label htmlFor="bio" className="text-foreground mb-2 block">
                    Bio
                  </Label>
                  <textarea
                    id="bio"
                    value={editedUser.bio}
                    onChange={(e) =>
                      setEditedUser({ ...editedUser, bio: e.target.value })
                    }
                    disabled={!isEditing}
                    placeholder="Parlez un peu de vous..."
                    rows={4}
                    className="w-full px-3 py-2 bg-background border border-input rounded-lg text-foreground disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>

                {isEditing && (
                  <div className="flex gap-3 pt-4">
                    <Button
                      onClick={handleSave}
                      className="flex-1 bg-green-600 hover:bg-green-700"
                    >
                      <Save className="w-4 h-4 mr-2" />
                      Enregistrer
                    </Button>
                    <Button
                      onClick={handleCancel}
                      variant="outline"
                      className="flex-1"
                    >
                      <X className="w-4 h-4 mr-2" />
                      Annuler
                    </Button>
                  </div>
                )}
              </div>
            </Card>

            <Card className="p-6 border-border">
              <h3 className="text-foreground mb-4 flex items-center gap-2">
                <Shield className="w-5 h-5 text-green-600" />
                Vérifications
              </h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-950/20 rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-green-100 dark:bg-green-950/50 rounded-full flex items-center justify-center">
                      <Mail className="w-5 h-5 text-green-600" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Email vérifié
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Vérifié le 15 sept. 2024
                      </p>
                    </div>
                  </div>
                  <span className="text-green-600 font-medium text-sm">
                    ✓ Vérifié
                  </span>
                </div>

                <div className="flex items-center justify-between p-3 bg-yellow-50 dark:bg-yellow-950/20 rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-yellow-100 dark:bg-yellow-950/50 rounded-full flex items-center justify-center">
                      <Phone className="w-5 h-5 text-yellow-600" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Téléphone
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Non vérifié
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-yellow-700 dark:text-yellow-500 border-yellow-300 dark:border-yellow-700"
                  >
                    Vérifier
                  </Button>
                </div>

                <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-900 rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center">
                      <User className="w-5 h-5 text-gray-600" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Carte étudiante
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Non vérifié
                      </p>
                    </div>
                  </div>
                  <Button size="sm" variant="outline">
                    Vérifier
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        )}

        {activeTab === 'payment' && (
          <div className="space-y-6">
            <Card className="p-6 bg-gradient-to-br from-purple-50 to-white dark:from-purple-950/20 dark:to-card border-purple-200 dark:border-purple-800 opacity-60">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-foreground flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-purple-600" />
                  Wallet La Cité
                  <span className="text-xs bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1 rounded">
                    Bientôt disponible
                  </span>
                </h3>
                <Button
                  size="sm"
                  className="bg-purple-600 hover:bg-purple-700"
                  disabled
                >
                  <Plus className="w-4 h-4 mr-1" />
                  Recharger
                </Button>
              </div>
              <div className="text-center py-4">
                <p className="text-sm text-muted-foreground mb-2">
                  Solde disponible
                </p>
                <p className="text-4xl font-bold text-purple-600">0.00$</p>
              </div>
            </Card>

            <Card className="p-6 border-border">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-foreground flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-green-600" />
                  Cartes enregistrées
                  <span className="text-xs bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1 rounded">
                    Mock
                  </span>
                </h3>
                <Button size="sm" variant="outline" disabled>
                  <Plus className="w-4 h-4 mr-1" />
                  Ajouter
                </Button>
              </div>

              <div className="space-y-3">
                {savedCards.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p>Aucune carte enregistrée</p>
                  </div>
                ) : (
                  savedCards.map((card) => (
                    <div
                      key={card.id}
                      className="flex items-center justify-between p-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-blue-700 rounded-lg flex items-center justify-center">
                          <CreditCard className="w-6 h-6 text-white" />
                        </div>
                        <div>
                          <p className="text-foreground font-medium">
                            {card.brand} •••• {card.last4}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Expire {card.expiry}
                          </p>
                        </div>
                      </div>
                      <Button
                        onClick={() => handleDeleteCard(card.id)}
                        variant="ghost"
                        size="icon"
                        className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card className="p-6 border-border">
              <h3 className="text-foreground mb-4">Historique des paiements</h3>
              <div className="space-y-3">
                {paymentHistoryLoading ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Loader2 className="w-8 h-8 mx-auto mb-3 animate-spin" />
                    <p>Chargement de l’historique...</p>
                  </div>
                ) : paymentHistory.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p>Aucun paiement</p>
                  </div>
                ) : (
                  paymentHistory.map((payment) => {
                    const date = new Date(payment.createdAt).toLocaleDateString(
                      'fr-FR',
                      {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      },
                    );

                    return (
                      <div
                        key={payment.id}
                        className="flex items-center justify-between p-4 bg-muted/50 rounded-lg"
                      >
                        <div className="flex-1">
                          <p className="text-foreground font-medium">
                            {payment.method}
                          </p>
                          <p className="text-sm text-muted-foreground">{date}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-foreground font-medium">
                            {formatAmount(payment.amount)}
                          </p>
                          <span className={`text-xs ${paymentToneClass[payment.displayStatusTone]}`}>
                            {payment.displayStatusLabel}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>
          </div>
        )}

        {activeTab === 'ratings' && <UserRatings userName={user?.name} />}

        {activeTab === 'settings' && (
          <div className="space-y-6">
            <Card className="p-6 border-border">
              <h3 className="text-foreground mb-4 flex items-center gap-2">
                <Bell className="w-5 h-5 text-green-600" />
                Notifications
              </h3>
              <div className="space-y-4">
                {[
                  {
                    key: 'booking',
                    label: 'Nouvelles réservations',
                    desc: 'Recevoir une notification pour chaque nouvelle réservation',
                  },
                  {
                    key: 'messages',
                    label: 'Messages',
                    desc: 'Être notifié des nouveaux messages',
                  },
                  {
                    key: 'reminders',
                    label: 'Rappels de trajet',
                    desc: 'Rappel 1h avant le départ',
                  },
                  {
                    key: 'promotions',
                    label: 'Promotions',
                    desc: 'Recevoir les offres et promotions',
                  },
                ].map((setting) => (
                  <div
                    key={setting.key}
                    className="flex items-center justify-between py-3 border-b border-border last:border-0"
                  >
                    <div className="flex-1">
                      <p className="text-foreground font-medium">
                        {setting.label}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {setting.desc}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label={setting.label}
                        checked={
                          preferences.notifications[
                            setting.key as keyof typeof preferences.notifications
                          ]
                        }
                        onChange={(e) =>
                          handlePreferenceChange(
                            'notifications',
                            setting.key,
                            e.target.checked,
                          )
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-300 dark:bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-600" />
                    </label>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-6 border-border">
              <h3 className="text-foreground mb-4 flex items-center gap-2">
                <Shield className="w-5 h-5 text-green-600" />
                Confidentialité
              </h3>
              <div className="space-y-4">
                {[
                  {
                    key: 'profilePublic',
                    label: 'Profil public',
                    desc: 'Permettre aux autres utilisateurs de voir votre profil',
                  },
                  {
                    key: 'showPhone',
                    label: 'Afficher mon numéro',
                    desc: 'Partager mon numéro avec les passagers confirmés',
                  },
                  {
                    key: 'rideHistory',
                    label: 'Historique des trajets',
                    desc: 'Afficher mon historique sur mon profil public',
                  },
                ].map((setting) => (
                  <div
                    key={setting.key}
                    className="flex items-center justify-between py-3 border-b border-border last:border-0"
                  >
                    <div className="flex-1">
                      <p className="text-foreground font-medium">
                        {setting.label}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {setting.desc}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label={setting.label}
                        checked={
                          preferences.privacy[
                            setting.key as keyof typeof preferences.privacy
                          ]
                        }
                        onChange={(e) =>
                          handlePreferenceChange(
                            'privacy',
                            setting.key,
                            e.target.checked,
                          )
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-300 dark:bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-600" />
                    </label>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-6 border-border">
              <h3 className="text-foreground mb-4 flex items-center gap-2">
                <Lock className="w-5 h-5 text-green-600" />
                Mot de passe
              </h3>
              {!isPasswordEditing ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-4">
                  <p className="text-foreground font-medium tracking-wider">
                    ********
                  </p>
                  <Button
                    type="button"
                    onClick={() => setIsPasswordEditing(true)}
                    className="bg-green-600 hover:bg-green-700"
                  >
                    Modifier
                  </Button>
                </div>
              ) : (
                <form onSubmit={handlePasswordChange} className="space-y-4">
                  <div>
                    <Label
                      htmlFor="currentPassword"
                      className="text-foreground mb-2 block"
                    >
                      Mot de passe actuel
                    </Label>
                    <Input
                      id="currentPassword"
                      type="password"
                      placeholder="********"
                      value={passwordForm.currentPassword}
                      onChange={(event) =>
                        setPasswordForm((previous) => ({
                          ...previous,
                          currentPassword: event.target.value,
                        }))
                      }
                      autoComplete="current-password"
                      className="h-10 bg-white dark:bg-background border-gray-300 dark:border-input"
                    />
                  </div>

                  <div>
                    <Label
                      htmlFor="newPassword"
                      className="text-foreground mb-2 block"
                    >
                      Nouveau mot de passe
                    </Label>
                    <Input
                      id="newPassword"
                      type="password"
                      placeholder="********"
                      value={passwordForm.newPassword}
                      onChange={(event) =>
                        setPasswordForm((previous) => ({
                          ...previous,
                          newPassword: event.target.value,
                        }))
                      }
                      autoComplete="new-password"
                      className="h-10 bg-white dark:bg-background border-gray-300 dark:border-input"
                    />
                  </div>

                  <div>
                    <Label
                      htmlFor="confirmPassword"
                      className="text-foreground mb-2 block"
                    >
                      Confirmer le nouveau mot de passe
                    </Label>
                    <Input
                      id="confirmPassword"
                      type="password"
                      placeholder="********"
                      value={passwordForm.confirmPassword}
                      onChange={(event) =>
                        setPasswordForm((previous) => ({
                          ...previous,
                          confirmPassword: event.target.value,
                        }))
                      }
                      autoComplete="new-password"
                      className="h-10 bg-white dark:bg-background border-gray-300 dark:border-input"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="submit"
                      disabled={isUpdatingPassword}
                      className="bg-green-600 hover:bg-green-700"
                    >
                      {isUpdatingPassword
                        ? 'Mise a jour...'
                        : 'Enregistrer'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setIsPasswordEditing(false);
                        setPasswordForm({
                          currentPassword: '',
                          newPassword: '',
                          confirmPassword: '',
                        });
                      }}
                    >
                      Annuler
                    </Button>
                  </div>
                </form>
              )}
            </Card>

            <Card className="p-6 border-red-200 dark:border-red-800 bg-red-50/50 dark:bg-red-950/10">
              <h3 className="text-red-600 mb-4">Zone dangereuse</h3>
              <div className="space-y-3">
                <Button
                  onClick={handleDeactivateAccount}
                  variant="outline"
                  className="w-full border-red-600 text-red-600 hover:bg-red-600 hover:text-white"
                >
                  Désactiver mon compte
                </Button>
                <Button
                  onClick={handleDeleteAccount}
                  variant="outline"
                  className="w-full border-red-600 text-red-600 hover:bg-red-600 hover:text-white"
                >
                  Supprimer mon compte
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
