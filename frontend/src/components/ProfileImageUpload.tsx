import { useState, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { usersApi } from '../lib/api/users.api';

interface ProfileImageUploadProps {
  currentImage?: string | null;
  onImageUploaded: (imageUrl: string) => void;
  disabled?: boolean;
}

export function ProfileImageUpload({
  currentImage,
  onImageUploaded,
  disabled = false,
}: ProfileImageUploadProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      toast.error('Image trop volumineuse (max 5MB)');
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      toast.error('Format d\'image non supporté (JPEG, PNG, WebP, GIF)');
      return;
    }

    // Create preview
    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result as string);
    };
    reader.readAsDataURL(file);

    // Upload immediately
    uploadImage(file);
  };

  const uploadImage = async (file: File) => {
    setIsLoading(true);
    try {
      const response = await usersApi.uploadProfileImage(file);
      setPreview(null);
      onImageUploaded(response.profileImageUrl);
      toast.success('Photo de profil mise à jour');
    } catch (error) {
      console.error('Upload error:', error);
      toast.error(
        error instanceof Error ? error.message : 'Erreur lors du téléchargement'
      );
      setPreview(null);
    } finally {
      setIsLoading(false);
      // Reset input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const displayImage = preview || currentImage;

  return (
    <div className="space-y-4">
      <div className="flex gap-4">
        {/* Image preview */}
        <div className="relative">
          <div className="w-24 h-24 rounded-full bg-gradient-to-br from-blue-100 to-purple-100 dark:from-blue-900/30 dark:to-purple-900/30 flex items-center justify-center overflow-hidden border-2 border-dashed border-gray-300 dark:border-gray-600">
            {displayImage ? (
              <img
                src={displayImage}
                alt="Profile"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="text-center text-gray-400 dark:text-gray-500 text-xs p-2">
                <Upload className="w-6 h-6 mx-auto mb-1" />
                Photo
              </div>
            )}
          </div>

          {isLoading && (
            <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-white animate-spin" />
            </div>
          )}
        </div>

        {/* Upload button */}
        <div className="flex flex-col justify-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            disabled={isLoading || disabled}
            className="hidden"
          />
          <Button
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading || disabled}
            variant="outline"
            className="gap-2"
          >
            {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            {isLoading ? 'Téléchargement...' : 'Changer la photo'}
          </Button>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Max 5MB • JPEG, PNG, WebP, GIF
          </p>
        </div>
      </div>
    </div>
  );
}

