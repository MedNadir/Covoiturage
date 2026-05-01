import { Navbar } from './Navbar';
import { PageHeader } from './PageHeader';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { ExternalLink, Video } from 'lucide-react';

type HelpVideo = {
  id: string;
  title: string;
  description: string;
  fileName: string;
};

const HELP_VIDEOS: HelpVideo[] = [
  {
    id: 'inscription-authentification',
    title: 'Inscription et authentification',
    description: 'Creer un compte et se connecter a la plateforme.',
    fileName: 'inscription _ authentification.mp4',
  },
  {
    id: 'recherche-trajets-navigation',
    title: 'Recherche trajets et navigation',
    description: 'Rechercher des trajets et naviguer dans l application.',
    fileName: 'recherche trajets et navigation.mp4',
  },
  {
    id: 'passager-conducteur-trajet-reservation-communication',
    title: 'Passager, conducteur, trajet, reservation et communication',
    description:
      'Passer de passager a conducteur, creer, reserver un trajet et communiquer.',
    fileName:
      'comment passer de passager a conducteur, creer ,reserver un trajet et communiquer.mp4',
  },
  {
    id: 'mon-profil',
    title: 'Mon profil',
    description: 'Modifier les informations et preferences de votre profil.',
    fileName: 'mon profil.mp4',
  },
  {
    id: 'changement-mot-de-passe',
    title: 'Changement de mot de passe',
    description: 'Mettre a jour votre mot de passe depuis votre profil.',
    fileName: 'changement de mot de passe.mp4',
  },
];

function getVideoUrl(fileName: string): string {
  return encodeURI(`/Video/${fileName}`);
}

export function HelpPage() {
  return (
    <div className="min-h-screen bg-background">
      <Navbar onPublishRide={() => {}} />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <PageHeader
          title="Aide"
          subtitle="Guides video pour utiliser l'application pas a pas."
        />

        {HELP_VIDEOS.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Aucune video</CardTitle>
              <CardDescription>Toutes les videos ont ete supprimees.</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
            {HELP_VIDEOS.map((video) => {
              const videoUrl = getVideoUrl(video.fileName);
              return (
                <Card key={video.id} className="overflow-hidden">
                  <CardHeader className="gap-2">
                    <CardTitle>
                      <a
                        href={videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-green-700 hover:text-green-800 hover:underline dark:text-green-400 dark:hover:text-green-300"
                      >
                        <Video className="h-4 w-4" />
                        {video.title}
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </CardTitle>
                    <CardDescription>{video.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="pb-6">
                    <a
                      href={videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-muted-foreground hover:text-foreground hover:underline"
                    >
                      Ouvrir la video
                    </a>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
