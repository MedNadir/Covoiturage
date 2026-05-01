import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { authApi } from '../lib/api/auth.api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMessage('');
    setErrorMessage('');

    const emailTrimmed = email.trim().toLowerCase();
    if (!emailTrimmed) {
      return;
    }

    setIsSubmitting(true);
    try {
      await authApi.forgotPassword({ email: emailTrimmed });
      setSuccessMessage(
        'Si un compte existe avec cet email, un lien de réinitialisation a été envoyé.',
      );
    } catch {
      setErrorMessage(
        "Impossible d’envoyer la demande pour le moment. Réessayez plus tard.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-emerald-50 px-4">
      <div className="w-full max-w-md rounded-lg border bg-white p-6 shadow-sm">
        <h1 className="mb-2">Mot de passe oublié</h1>
        <p className="text-sm text-muted-foreground mb-6">
          Entrez votre email pour recevoir un lien de reinitialisation.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          {successMessage && (
            <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-700">
              {successMessage}
            </div>
          )}

          {errorMessage && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {errorMessage}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="forgot-email">Email</Label>
            <Input
              id="forgot-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="numero@collegelacite.ca"
              required
              disabled={isSubmitting}
            />
          </div>

          <Button
            type="submit"
            className="w-full bg-green-600 hover:bg-green-700"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Envoi en cours...' : 'Envoyer le lien'}
          </Button>
        </form>

        <div className="mt-6">
          <Link to="/" className="text-sm text-green-600 hover:text-green-700">
            Retour a la connexion
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  return (
    <div className="min-h-screen flex items-center justify-center bg-emerald-50 px-4">
      <div className="w-full max-w-md rounded-lg border bg-white p-6 shadow-sm">
        <h1 className="mb-2">Reinitialisation du mot de passe</h1>
        <p className="text-sm text-muted-foreground">
          {token ? 'Lien de reinitialisation valide.' : 'Token de reinitialisation manquant.'}
        </p>
        <div className="mt-6">
          <Link to="/" className="text-sm text-green-600 hover:text-green-700">
            Retour a la connexion
          </Link>
        </div>
      </div>
    </div>
  );
}
