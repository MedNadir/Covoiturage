import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { authApi } from '../lib/api/auth.api';
import { ApiError } from '../lib/api/client';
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
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') ?? '').trim();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const isTokenFormatValid = useMemo(
    () =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[a-f0-9]{64}$/i.test(
        token,
      ),
    [token],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMessage('');
    setErrorMessage('');

    if (!isTokenFormatValid) {
      setErrorMessage('Token de reinitialisation invalide.');
      return;
    }

    if (newPassword.length < 8) {
      setErrorMessage('Le mot de passe doit contenir au moins 8 caracteres.');
      return;
    }

    if (newPassword.length > 128) {
      setErrorMessage('Le mot de passe ne doit pas depasser 128 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Les mots de passe ne correspondent pas.');
      return;
    }

    setIsSubmitting(true);
    try {
      await authApi.resetPassword({ token, newPassword });
      setSuccessMessage('Mot de passe reinitialise. Redirection vers la connexion...');
      setTimeout(() => navigate('/'), 1200);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setErrorMessage('Lien de reinitialisation invalide ou expire.');
      } else {
        setErrorMessage('Impossible de reinitialiser le mot de passe pour le moment.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-emerald-50 px-4">
      <div className="w-full max-w-md rounded-lg border bg-white p-6 shadow-sm">
        <h1 className="mb-2">Reinitialisation du mot de passe</h1>

        {!isTokenFormatValid ? (
          <>
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              Token de reinitialisation invalide ou manquant.
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              Demandez un nouveau lien depuis la page mot de passe oublie.
            </p>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground mb-6">
              Saisissez votre nouveau mot de passe.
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
                <Label htmlFor="new-password">Nouveau mot de passe</Label>
                <Input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  disabled={isSubmitting}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirmer le mot de passe</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  disabled={isSubmitting}
                />
              </div>

              <Button
                type="submit"
                className="w-full bg-green-600 hover:bg-green-700"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Reinitialisation en cours...' : 'Reinitialiser le mot de passe'}
              </Button>
            </form>
          </>
        )}

        <div className="mt-6">
          <Link to="/" className="text-sm text-green-600 hover:text-green-700">
            Retour a la connexion
          </Link>
        </div>
      </div>
    </div>
  );
}
