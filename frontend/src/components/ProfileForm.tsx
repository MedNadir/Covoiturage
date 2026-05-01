import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { UserAvatar } from './UserAvatar';
import { ProfileImageUpload } from './ProfileImageUpload';
import { useAuth } from '../contexts/AuthContext';
import { usersApi } from '../lib/api/users.api';
import { useProfileImage } from '../hooks/useProfileImage';

export function ProfileForm() {
  const { user, updateUser, isLoading } = useAuth();
  const { currentImage, onImageUploaded } = useProfileImage();

  const [formData, setFormData] = useState({
    firstName: user?.firstName || '',
    lastName: user?.lastName || '',
    phone: user?.phone || '',
    bio: user?.bio || '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await updateUser(formData);
      toast.success('Profil mis à jour avec succès');
    } catch (error) {
      toast.error('Erreur lors de la mise à jour du profil');
      console.error('Profile update error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!user) {
    return <div>Chargement...</div>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      {/* Profile Image Section */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
          Photo de profil
        </h3>
        <ProfileImageUpload
          currentImage={currentImage}
          onImageUploaded={onImageUploaded}
          disabled={isLoading || isSubmitting}
        />
      </div>

      {/* Divider */}
      <div className="border-t border-gray-200 dark:border-gray-700" />

      {/* Profile Info Section */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
          Informations personnelles
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="firstName" className="text-sm font-medium">
              Prénom
            </Label>
            <Input
              id="firstName"
              name="firstName"
              type="text"
              value={formData.firstName}
              onChange={handleChange}
              disabled={isSubmitting}
              className="mt-1"
              placeholder="Votre prénom"
            />
          </div>

          <div>
            <Label htmlFor="lastName" className="text-sm font-medium">
              Nom
            </Label>
            <Input
              id="lastName"
              name="lastName"
              type="text"
              value={formData.lastName}
              onChange={handleChange}
              disabled={isSubmitting}
              className="mt-1"
              placeholder="Votre nom"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="phone" className="text-sm font-medium">
            Téléphone
          </Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            value={formData.phone}
            onChange={handleChange}
            disabled={isSubmitting}
            className="mt-1"
            placeholder="+33 6 12 34 56 78"
          />
        </div>

        <div>
          <Label htmlFor="bio" className="text-sm font-medium">
            Bio
          </Label>
          <Textarea
            id="bio"
            name="bio"
            value={formData.bio}
            onChange={handleChange}
            disabled={isSubmitting}
            className="mt-1"
            placeholder="Parlez un peu de vous..."
          />
        </div>
      </div>

      {/* Email (Read-only) */}
      <div className="space-y-4 bg-gray-50 dark:bg-gray-900/50 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
          Compte
        </h3>
        <div>
          <Label className="text-sm font-medium">Email</Label>
          <div className="mt-1 text-gray-700 dark:text-gray-300 p-2 bg-gray-100 dark:bg-gray-800 rounded">
            {user.email}
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Adresse email non modifiable
          </p>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-3 pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setFormData({
              firstName: user.firstName,
              lastName: user.lastName,
              phone: user.phone,
              bio: user.bio,
            });
          }}
          disabled={isSubmitting}
          className="flex-1"
        >
          Annuler
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting}
          className="flex-1 bg-blue-600 hover:bg-blue-700"
        >
          {isSubmitting ? 'Enregistrement...' : 'Enregistrer les modifications'}
        </Button>
      </div>
    </form>
  );
}

