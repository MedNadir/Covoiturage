import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Checkbox } from './ui/checkbox';
import { Eye, EyeOff, Mail, Lock, User, GraduationCap } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ApiError } from '../lib/api/client';
import { getHomeRouteForRole } from '../lib/session';

interface RegisterFormProps {
  onSwitchToLogin: () => void;
}

export function RegisterForm({ onSwitchToLogin }: RegisterFormProps) {
  const navigate = useNavigate();
  const { register } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    university: '',
    password: '',
    confirmPassword: '',
  });

  const handleChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    const firstNameTrimmed = formData.firstName.trim();
    const lastNameTrimmed = formData.lastName.trim();
    const emailTrimmed = formData.email.trim();
    const passwordTrimmed = formData.password.trim();

    if (!firstNameTrimmed) {
      newErrors.firstName = 'Prénom requis';
    } else if (firstNameTrimmed.length < 2) {
      newErrors.firstName = 'Minimum 2 caractères';
    }
    if (!lastNameTrimmed) {
      newErrors.lastName = 'Nom requis';
    } else if (lastNameTrimmed.length < 2) {
      newErrors.lastName = 'Minimum 2 caractères';
    }
    if (!emailTrimmed) {
      newErrors.email = 'Email requis';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      newErrors.email = 'Email invalide';
    }
    if (!passwordTrimmed) {
      newErrors.password = 'Mot de passe requis';
    } else if (passwordTrimmed.length < 8) {
      newErrors.password = 'Minimum 8 caractères';
    }
    if (!formData.confirmPassword) {
      newErrors.confirmPassword = 'Confirmation requise';
    } else if (passwordTrimmed !== formData.confirmPassword.trim()) {
      newErrors.confirmPassword = 'Les mots de passe ne correspondent pas';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const registeredUser = await register({
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        email: formData.email.trim().toLowerCase(),
        password: formData.password.trim(),
      });
      navigate(getHomeRouteForRole(registeredUser.role));
    } catch (err) {
      let errorMessage = 'Erreur lors de l\'inscription';
      if (err instanceof ApiError) {
        if (err.status === 409) {
          errorMessage = 'Email déjà utilisé';
          setErrors({ ...errors, email: errorMessage });
        } else {
          errorMessage = err.message;
        }
      }
      toast.error(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto px-4 py-6 sm:p-8">
      <div className="mb-6 sm:mb-8">
        <h1 className="mb-2">Créer un compte</h1>
        <p className="text-muted-foreground">Rejoignez la communauté de covoiturage</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="space-y-2">
            <Label htmlFor="firstName">Prénom</Label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <Input
                id="firstName"
                type="text"
                placeholder="Jean"
                value={formData.firstName}
                onChange={(e) => handleChange('firstName', e.target.value)}
                disabled={isSubmitting}
                minLength={2}
                className="pl-10"
                required
              />
            </div>
            {errors.firstName && (
              <p className="text-xs text-red-600">{errors.firstName}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="lastName">Nom</Label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <Input
                id="lastName"
                type="text"
                placeholder="Dupont"
                value={formData.lastName}
                onChange={(e) => handleChange('lastName', e.target.value)}
                disabled={isSubmitting}
                minLength={2}
                className="pl-10"
                required
              />
            </div>
            {errors.lastName && (
              <p className="text-xs text-red-600">{errors.lastName}</p>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email La Cité</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <Input
              id="email"
              type="email"
              placeholder="numero@collegelacite.ca"
              value={formData.email}
              onChange={(e) => handleChange('email', e.target.value)}
              disabled={isSubmitting}
              className="pl-10"
              required
            />
          </div>
          {errors.email && (
            <p className="text-xs text-red-600">{errors.email}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="university">Programme</Label>
          <div className="relative">
            <GraduationCap className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5 z-10" />
            <select
              id="university"
              value={formData.university}
              onChange={(e) => handleChange('university', e.target.value)}
              disabled={isSubmitting}
              className="w-full h-10 rounded-md border border-input bg-input-background pl-10 pr-3 text-sm text-foreground outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="" disabled className="text-gray-500">
                Sélectionnez votre programme
              </option>
              <option value="info">Technologie de l'information</option>
              <option value="sante">Soins de santé</option>
              <option value="affaires">Administration des affaires</option>
              <option value="arts">Arts et design</option>
              <option value="hospi">Tourisme et hôtellerie</option>
              <option value="metiers">Métiers spécialisés</option>
              <option value="justice">Services policiers et juridiques</option>
              <option value="humains">Services à la personne</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Mot de passe</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              value={formData.password}
              onChange={(e) => handleChange('password', e.target.value)}
              disabled={isSubmitting}
              className="pl-10 pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              disabled={isSubmitting}
              className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 disabled:opacity-50"
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
          {errors.password && (
            <p className="text-xs text-red-600">{errors.password}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirmPassword">Confirmer le mot de passe</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <Input
              id="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              placeholder="••••••••"
              value={formData.confirmPassword}
              onChange={(e) => handleChange('confirmPassword', e.target.value)}
              disabled={isSubmitting}
              className="pl-10 pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              disabled={isSubmitting}
              className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 disabled:opacity-50"
            >
              {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
          {errors.confirmPassword && (
            <p className="text-xs text-red-600">{errors.confirmPassword}</p>
          )}
        </div>

        <div className="flex items-start space-x-2">
          <Checkbox id="terms" required disabled={isSubmitting} className="mt-0.5" />
          <label
            htmlFor="terms"
            className="text-xs sm:text-sm text-muted-foreground cursor-pointer leading-tight"
          >
            J'accepte les{' '}
            <a href="#" className="text-green-600 hover:text-green-700">
              conditions d'utilisation
            </a>{' '}
            et la{' '}
            <a href="#" className="text-green-600 hover:text-green-700">
              politique de confidentialité
            </a>
          </label>
        </div>

        <Button
          type="submit"
          disabled={isSubmitting}
          className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-50"
        >
          {isSubmitting ? 'Création en cours...' : 'Créer mon compte'}
        </Button>
      </form>

      <div className="mt-4 sm:mt-6 text-center">
        <p className="text-sm text-muted-foreground">
          Vous avez déjà un compte ?{' '}
          <button
            onClick={onSwitchToLogin}
            className="text-green-600 hover:text-green-700"
          >
            Se connecter
          </button>
        </p>
      </div>
    </div>
  );
}
