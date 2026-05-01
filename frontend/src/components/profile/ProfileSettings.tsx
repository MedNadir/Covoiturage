import { Bell, Lock } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Switch } from '../ui/switch';

type NotificationSettings = {
  booking: boolean;
  messages: boolean;
  reminders: boolean;
  promotions: boolean;
};

type PrivacySettings = {
  profilePublic: boolean;
  showPhone: boolean;
  rideHistory: boolean;
};

interface ProfileSettingsProps {
  notificationSettings: NotificationSettings;
  privacySettings: PrivacySettings;
  isDarkMode: boolean;
  onNotificationChange: (
    key: keyof NotificationSettings,
    checked: boolean,
  ) => Promise<void>;
  onPrivacyChange: (
    key: keyof PrivacySettings | 'darkMode',
    checked: boolean,
  ) => Promise<void>;
  onDeactivateAccount: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function ProfileSettings({
  notificationSettings,
  privacySettings,
  isDarkMode,
  onNotificationChange,
  onPrivacyChange,
  onDeactivateAccount,
  onDeleteAccount,
}: ProfileSettingsProps) {
  return (
    <>
      <Card className="p-6 border-border">
        <h3 className="font-medium mb-4 flex items-center gap-2">
          <Bell className="w-4 h-4 text-green-600" />
          Notifications
        </h3>
        <div className="space-y-4">
          {[
            [
              'Nouvelles reservations',
              'Recevoir une notification pour chaque nouvelle reservation',
              'booking',
            ],
            ['Messages', 'Etre notifie des nouveaux messages', 'messages'],
            ['Rappels de trajet', 'Rappel 1h avant le depart', 'reminders'],
            ['Promotions', 'Recevoir les offres et promotions', 'promotions'],
          ].map(([label, description, key]) => (
            <div
              key={key}
              className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0 gap-4"
            >
              <div>
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">{description}</p>
              </div>
              <Switch
                checked={notificationSettings[key as keyof NotificationSettings]}
                className="data-[state=checked]:bg-green-600"
                onCheckedChange={(checked) => {
                  void onNotificationChange(
                    key as keyof NotificationSettings,
                    checked,
                  );
                }}
              />
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-6 border-border">
        <h3 className="font-medium mb-4 flex items-center gap-2">
          <Lock className="w-4 h-4 text-green-600" />
          Confidentialite
        </h3>
        <div className="space-y-4">
          {[
            [
              'Profil public',
              'Permettre aux autres utilisateurs de voir votre profil',
              'profilePublic',
            ],
            [
              'Afficher mon numero',
              'Partager mon numero avec les passagers confirmes',
              'showPhone',
            ],
            [
              'Historique des trajets',
              'Afficher mon historique sur mon profil public',
              'rideHistory',
            ],
            ['Mode sombre', 'Activer le theme sombre', 'darkMode'],
          ].map(([label, description, key]) => (
            <div
              key={key}
              className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0 gap-4"
            >
              <div>
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">{description}</p>
              </div>
              <Switch
                checked={
                  key === 'darkMode'
                    ? isDarkMode
                    : privacySettings[key as keyof PrivacySettings]
                }
                className="data-[state=checked]:bg-green-600"
                onCheckedChange={(checked) => {
                  void onPrivacyChange(
                    key as keyof PrivacySettings | 'darkMode',
                    checked,
                  );
                }}
              />
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-6 border-red-200 bg-red-50/40">
        <h3 className="font-medium mb-4 text-red-700">Zone dangereuse</h3>
        <div className="space-y-2">
          <Button
            variant="outline"
            className="w-full border-red-300 text-red-700 hover:bg-red-100"
            onClick={() => {
              void onDeactivateAccount();
            }}
          >
            Desactiver mon compte
          </Button>
          <Button
            variant="outline"
            className="w-full border-red-300 text-red-700 hover:bg-red-100"
            onClick={() => {
              void onDeleteAccount();
            }}
          >
            Supprimer mon compte
          </Button>
        </div>
      </Card>
    </>
  );
}

