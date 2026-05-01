import { useAuth } from '../contexts/AuthContext';

/**
 * Hook pour gérer l'upload de photo de profil avec intégration au contexte d'auth
 */
export function useProfileImage() {
  const { user, updateProfileImage } = useAuth();

  const getCurrentImage = () => {
    return user?.profileImageUrl || user?.image;
  };

  const handleImageUploaded = (imageUrl: string) => {
    updateProfileImage(imageUrl);
  };

  return {
    currentImage: getCurrentImage(),
    onImageUploaded: handleImageUploaded,
  };
}

