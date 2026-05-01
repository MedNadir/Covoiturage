import React from 'react';
import { CreditCard, Mail, Phone, Settings, Shield, User, Wallet } from 'lucide-react';
import { Button } from '../ui/button.js';
import { Card } from '../ui/card.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { formatDateForDisplay } from '../../lib/utils/date.js';
import { ProfileHeader } from './ProfileHeader.js';
import { ProfileSettings } from './ProfileSettings.js';
import { useProfile } from './useProfile.js';

export function ProfilePage() {
  const profile = useProfile();
  const paymentToneClass: Record<
    (typeof profile.payments)[number]['displayStatusTone'],
    string
  > = {
    success: 'text-green-600',
    warning: 'text-yellow-600',
    danger: 'text-red-600',
    info: 'text-blue-600',
    muted: 'text-muted-foreground',
  };

  return (
    <div className="min-h-screen bg-background">
      <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        <div>
          <h1 className="text-3xl text-foreground">Mon Profil</h1>
          <p className="text-muted-foreground">
            Gerez vos informations personnelles et preferences
          </p>
        </div>

        <ProfileHeader
          fullName={profile.fullName}
          email={profile.user?.email}
          image={profile.user?.image}
          onEdit={() => {
            profile.setActiveTab('info');
            profile.setIsEditing(true);
          }}
        />

        <div className="flex gap-2 border-b pb-3 overflow-x-auto">
          <Button
            variant={profile.activeTab === 'info' ? 'default' : 'outline'}
            className={
              profile.activeTab === 'info' ? 'bg-green-600 hover:bg-green-700' : ''
            }
            onClick={() => profile.setActiveTab('info')}
          >
            <User className="w-4 h-4 mr-2" />
            Informations
          </Button>
          <Button
            variant={profile.activeTab === 'payment' ? 'default' : 'outline'}
            className={
              profile.activeTab === 'payment' ? 'bg-green-600 hover:bg-green-700' : ''
            }
            onClick={() => profile.setActiveTab('payment')}
          >
            <CreditCard className="w-4 h-4 mr-2" />
            Paiement
          </Button>
          <Button
            variant={profile.activeTab === 'settings' ? 'default' : 'outline'}
            className={
              profile.activeTab === 'settings' ? 'bg-green-600 hover:bg-green-700' : ''
            }
            onClick={() => profile.setActiveTab('settings')}
          >
            <Settings className="w-4 h-4 mr-2" />
            Parametres
          </Button>
        </div>

        {profile.activeTab === 'info' && (
          <>
            <Card className="p-6 border-border">
              <h3 className="text-foreground font-medium mb-4 flex items-center gap-2">
                <User className="w-4 h-4 text-green-600" />
                Informations personnelles
              </h3>

              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="firstName">Prenom</Label>
                    <Input
                      id="firstName"
                      value={profile.firstName}
                      onChange={(e) => profile.setFirstName(e.target.value)}
                      disabled={!profile.isEditing}
                      className="mt-2"
                    />
                  </div>
                  <div>
                    <Label htmlFor="lastName">Nom</Label>
                    <Input
                      id="lastName"
                      value={profile.lastName}
                      onChange={(e) => profile.setLastName(e.target.value)}
                      disabled={!profile.isEditing}
                      className="mt-2"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="email">Adresse email</Label>
                  <div className="mt-2 flex items-center gap-2 px-3 py-2 border border-input rounded-md bg-muted/30 text-muted-foreground">
                    <Mail className="w-4 h-4" />
                    <span>{profile.user?.email || '-'}</span>
                  </div>
                </div>

                <div>
                  <Label htmlFor="phone">Numero de telephone</Label>
                  <div className="relative mt-2">
                    <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="phone"
                      value={profile.phone}
                      onChange={(e) => profile.setPhone(e.target.value)}
                      disabled={!profile.isEditing}
                      className="pl-9"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="bio">Bio</Label>
                  <textarea
                    id="bio"
                    title="Bio"
                    placeholder="Parlez un peu de vous"
                    value={profile.bio}
                    onChange={(e) => profile.setBio(e.target.value)}
                    disabled={!profile.isEditing}
                    rows={4}
                    className="mt-2 w-full px-3 py-2 border border-input rounded-md bg-background"
                  />
                </div>

                {profile.isEditing && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <Button
                      onClick={() => {
                        void profile.handleSaveProfile();
                      }}
                      className="bg-green-600 hover:bg-green-700"
                      disabled={profile.isSubmitting}
                    >
                      {profile.isSubmitting ? 'Enregistrement...' : 'Enregistrer'}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={profile.handleCancel}
                      disabled={profile.isSubmitting}
                    >
                      Annuler
                    </Button>
                  </div>
                )}
              </div>
            </Card>

            <Card className="p-6 border-border">
              <h3 className="text-foreground font-medium mb-4 flex items-center gap-2">
                <Shield className="w-4 h-4 text-green-600" />
                Verifications
              </h3>
              <p className="text-sm text-muted-foreground">
                Fonctionnalite en cours de developpement
              </p>
            </Card>
          </>
        )}

        {profile.activeTab === 'payment' && (
          <>
            <Card className="p-6 border-purple-200 bg-purple-50/40">
              <div className="flex items-center justify-between">
                <h3 className="font-medium flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-purple-600" />
                  Wallet La Cite
                </h3>
              </div>
              <div className="mt-6 text-center">
                <p className="text-xs text-muted-foreground">Solde disponible</p>
                <p className="text-3xl font-semibold text-purple-700">
                  {(profile.walletAmount / 100).toFixed(2)}$
                </p>
              </div>
            </Card>

            <Card className="p-6 border-border">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-medium flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-green-600" />
                  Cartes enregistrees
                </h3>
              </div>

              <p className="text-sm text-muted-foreground">
                Fonctionnalite en cours de developpement
              </p>
            </Card>

            <Card className="p-6 border-border">
              <h3 className="font-medium mb-4">Historique des paiements</h3>
              {profile.isLoadingPayments ? (
                <p className="text-sm text-muted-foreground">Chargement...</p>
              ) : profile.payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun paiement pour le moment.</p>
              ) : (
                <div className="space-y-2">
                  {profile.payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="p-3 rounded-md border bg-muted/20 flex items-center justify-between"
                    >
                      <div>
                        <p className="text-sm font-medium">
                          {payment.method.toUpperCase()} - {payment.currency.toUpperCase()}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateForDisplay(payment.createdAt, 'fr-CA', {
                            year: 'numeric',
                            month: '2-digit',
                            day: '2-digit',
                          })}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold">
                          {(payment.amount / 100).toFixed(2)}$
                        </p>
                        <p className={`text-xs ${paymentToneClass[payment.displayStatusTone]}`}>
                          {payment.displayStatusLabel}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </>
        )}

        {profile.activeTab === 'settings' && (
          <ProfileSettings
            notificationSettings={profile.notificationSettings}
            privacySettings={profile.privacySettings}
            isDarkMode={profile.isDarkMode}
            onNotificationChange={profile.updateNotificationSetting}
            onPrivacyChange={profile.updatePrivacySetting}
            onDeactivateAccount={profile.deactivateAccount}
            onDeleteAccount={profile.deleteAccount}
          />
        )}
      </main>
    </div>
  );
}

