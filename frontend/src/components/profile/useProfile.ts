import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { useApp } from '../../contexts/AppContext';
import { authApi } from '../../lib/api/auth.api';
import { usersApi } from '../../lib/api/users.api';
import { paymentApi, type PaymentRecord } from '../../lib/api/payment.api';
import { ApiError } from '../../lib/api/client';
import type { ApiUser } from '../../lib/api/types';

export type ProfileTab = 'info' | 'payment' | 'settings';

export function useProfile() {
  const navigate = useNavigate();
  const { user, logout, updateUser } = useAuth();
  const { isDarkMode, toggleDarkMode } = useApp();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>('info');
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [isLoadingPayments, setIsLoadingPayments] = useState(false);

  const [notificationSettings, setNotificationSettings] = useState({
    booking: true,
    messages: true,
    reminders: true,
    promotions: false,
  });

  const [privacySettings, setPrivacySettings] = useState({
    profilePublic: true,
    showPhone: false,
    rideHistory: false,
  });
  const userId = user?.id;

  useEffect(() => {
    setFirstName(user?.firstName || '');
    setLastName(user?.lastName || '');
  }, [user?.firstName, user?.lastName]);

  useEffect(() => {
    if (!userId) return;

    let active = true;
    (async () => {
      try {
        const me = await authApi.me();
        if (!active) return;
        setPhone((me as ApiUser).phone ?? '');
        setBio((me as ApiUser).bio ?? '');

        const prefs = await usersApi.getPreferences();
        if (!active) return;
        setNotificationSettings(prefs.notifications);
        setPrivacySettings(prefs.privacy);
      } catch {
        // Conserve l'etat local courant en cas d'indisponibilite API.
      }
    })();

    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (activeTab !== 'payment') return;

    let active = true;
    setIsLoadingPayments(true);

    (async () => {
      try {
        const history = await paymentApi.getMineHistory();
        if (active) {
          setPayments(history);
        }
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.message
            : 'Impossible de charger les paiements';
        toast.error(message);
      } finally {
        if (active) {
          setIsLoadingPayments(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [activeTab]);

  const fullName = useMemo(() => {
    const value = `${firstName} ${lastName}`.trim();
    return value || user?.email || 'Utilisateur';
  }, [firstName, lastName, user?.email]);

  const walletAmount = useMemo(() => {
    return payments
      .filter((payment) => payment.isSuccessful)
      .reduce((total, payment) => total + payment.amount, 0);
  }, [payments]);

  const handleCancel = () => {
    setFirstName(user?.firstName || '');
    setLastName(user?.lastName || '');
    setPhone('');
    setBio('');
    setIsEditing(false);
  };

  const handleSaveProfile = async () => {
    if (!user || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await updateUser({ firstName, lastName, phone, bio });
      toast.success('Profil mis a jour');
      setIsEditing(false);
      navigate('/dashboard', { replace: true });
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'Echec de mise a jour';
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const updateNotificationSetting = async (
    key: keyof typeof notificationSettings,
    checked: boolean,
  ) => {
    const previous = notificationSettings;
    setNotificationSettings({ ...notificationSettings, [key]: checked });

    try {
      await usersApi.updatePreferences({ notifications: { [key]: checked } });
    } catch {
      setNotificationSettings(previous);
      toast.error('Impossible de sauvegarder les notifications');
    }
  };

  const updatePrivacySetting = async (
    key: keyof typeof privacySettings | 'darkMode',
    checked: boolean,
  ) => {
    if (key === 'darkMode') {
      if (checked !== isDarkMode) {
        toggleDarkMode();
      }
      return;
    }

    const previous = privacySettings;
    setPrivacySettings({ ...privacySettings, [key]: checked });

    try {
      await usersApi.updatePreferences({ privacy: { [key]: checked } });
    } catch {
      setPrivacySettings(previous);
      toast.error('Impossible de sauvegarder la confidentialite');
    }
  };

  const deactivateAccount = async () => {
    try {
      await usersApi.deactivateMe();
      toast.success('Compte desactive');
      await logout();
      navigate('/', { replace: true });
    } catch {
      toast.error('Impossible de desactiver le compte');
    }
  };

  const deleteAccount = async () => {
    const password = window.prompt(
      'Confirmez votre mot de passe pour supprimer le compte',
    );
    if (!password) return;

    try {
      await usersApi.deleteMe(password);
      toast.success('Compte supprime');
      await logout();
      navigate('/', { replace: true });
    } catch {
      toast.error('Suppression du compte impossible');
    }
  };

  return {
    user,
    fullName,
    firstName,
    setFirstName,
    lastName,
    setLastName,
    phone,
    setPhone,
    bio,
    setBio,
    isEditing,
    setIsEditing,
    isSubmitting,
    activeTab,
    setActiveTab,
    isLoadingPayments,
    payments,
    walletAmount,
    notificationSettings,
    privacySettings,
    isDarkMode,
    handleCancel,
    handleSaveProfile,
    updateNotificationSetting,
    updatePrivacySetting,
    deactivateAccount,
    deleteAccount,
  };
}

