import asyncio
import re
import shutil
import subprocess
from pathlib import Path

import edge_tts
import imageio_ffmpeg


ROOT = Path(__file__).resolve().parents[2]
VIDEO_DIR = ROOT / "frontend" / "public" / "Video"
BACKUP_DIR = ROOT / "frontend" / "public" / "Video_original"
TEMP_DIR = ROOT / "frontend" / "public" / "_tts_tmp"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "fr-CA-SylvieNeural"


SYNCED_SEGMENTS = {
    "inscription _ authentification.mp4": [
        (0.5, "Commencez sur la page créer un compte."),
        (7.0, "Entrez votre prénom et votre nom."),
        (15.0, "Saisissez ensuite votre adresse courriel."),
        (24.0, "Choisissez votre programme."),
        (34.0, "Entrez votre mot de passe."),
        (43.0, "Confirmez le mot de passe puis validez l inscription."),
        (56.0, "Une fois connecté, vous arrivez sur le tableau de bord."),
        (68.5, "Pour se déconnecter, cliquez sur Déconnexion."),
        (72.0, "Pour vous reconnecter plus tard, ouvrez la page bienvenue."),
        (80.0, "Saisissez votre courriel et votre mot de passe."),
        (88.5, "Cliquez sur se connecter pour revenir sur votre espace."),
    ],
    "recherche trajets et navigation.mp4": [
        (0.5, "Depuis l accueil, utilisez les champs de recherche de trajet."),
        (8.0, "Choisissez d abord le lieu de depart parmi les suggestions."),
        (16.0, "Renseignez ensuite la destination."),
        (25.0, "La carte peut s ouvrir pour confirmer le point selectionne."),
        (35.0, "Une fois les lieux definis, revenez au formulaire de recherche."),
        (45.0, "Vous pouvez ajuster la date, l heure ou les filtres disponibles."),
        (58.0, "L application enregistre aussi vos recherches recentes."),
        (70.0, "Depuis cette page, vous pouvez revoir les criteres deja utilises."),
        (84.0, "Des recommandations et des trajets proposes apparaissent plus bas."),
        (100.0, "Revenez ensuite a l ecran principal pour lancer une nouvelle recherche."),
    ],
    "comment passer de passager a conducteur, creer ,reserver un trajet et communiquer.mp4": [
        (0.5, "La vidéo commence sur le tableau de bord en mode passager."),
        (8.0, "Ouvrez le menu Mon Compte."),
        (16.0, "Passez ensuite en mode conducteur."),
        (24.0, "La page de création du trajet s affiche."),
        (32.0, "Saisissez le lieu de départ."),
        (40.0, "Entrez ensuite la destination."),
        (49.0, "Choisissez la date et l heure du trajet."),
        (58.0, "Réglez le nombre de places disponibles."),
        (67.0, "Ajoutez le prix demandé par passager."),
        (76.0, "Complétez les options et les préférences du trajet."),
        (86.0, "Vérifiez une dernière fois les informations."),
        (92.0, "Puis cliquez sur publier le trajet."),
        (98.0, "La carte s ouvre pour vérifier l itinéraire."),
        (104.0, "Le tableau de bord réapparaît avec le trajet créé."),
        (112.0, "Ouvrez la fiche du trajet pour voir sa gestion."),
        (120.0, "La partie réservation s affiche ensuite pour le passager."),
        (128.0, "Confirmez la réservation dans la fenêtre affichée."),
        (136.0, "Le message de confirmation de la réservation apparaît."),
        (145.0, "La demande reste ensuite en attente de réponse."),
        (152.0, "Ouvrez la messagerie liée au trajet."),
        (168.0, "Quand la réservation est acceptée, la conversation devient accessible."),
        (184.0, "Vous pouvez écrire un premier message dans le champ prévu."),
        (192.0, "Le message envoyé s affiche dans la conversation."),
        (206.0, "La réponse apparaît ensuite dans le fil de discussion."),
    ],
    "mon profil.mp4": [
        (0.5, "Depuis le tableau de bord, ouvrez votre profil."),
        (8.0, "Vous arrivez sur la page mon profil avec vos informations principales."),
        (16.0, "Dans l onglet informations, vous pouvez consulter et modifier vos donnees personnelles."),
        (24.0, "Activez le mode edition puis mettez a jour le nom, le telephone ou la bio."),
        (37.0, "Enregistrez les changements lorsque la modification est terminee."),
        (50.0, "Vous pouvez ensuite consulter les autres onglets du profil."),
        (56.0, "La section paiement permet de voir les cartes enregistrees et l historique."),
        (71.0, "Dans parametres, vous gerez les notifications et la confidentialite."),
        (83.0, "Plus bas, la section mot de passe permet de lancer une mise a jour securisee."),
    ],
    "changement de mot de passe.mp4": [
        (0.5, "Ouvrez votre profil puis allez dans l onglet parametres."),
        (5.5, "Descendez jusqu a la section mot de passe et cliquez sur modifier."),
        (9.5, "Saisissez d abord votre mot de passe actuel."),
        (13.0, "Entrez ensuite le nouveau mot de passe."),
        (16.5, "Confirmez le nouveau mot de passe dans le troisieme champ."),
        (20.0, "Cliquez sur enregistrer pour appliquer le changement."),
    ],
}


def get_duration(path: Path) -> float:
    result = subprocess.run(
        [FFMPEG, "-i", str(path)],
        capture_output=True,
        text=True,
        check=False,
    )
    match = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", result.stderr)
    if not match:
        raise RuntimeError(f"Unable to read duration for {path}")
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


async def synthesize(text: str, output_path: Path) -> None:
    communicate = edge_tts.Communicate(text=text, voice=VOICE)
    await communicate.save(str(output_path))


def ensure_backups() -> None:
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    for name in SYNCED_SEGMENTS:
        source = VIDEO_DIR / name
        backup = BACKUP_DIR / name
        if source.exists() and not backup.exists():
            shutil.copy2(source, backup)


def atempo_chain(playback_speed: float) -> str:
    if playback_speed <= 0:
        raise ValueError("playback_speed must be positive")

    filters = []
    while playback_speed > 2.0:
        filters.append("atempo=2.0")
        playback_speed /= 2.0
    while playback_speed < 0.5:
        filters.append("atempo=0.5")
        playback_speed /= 0.5
    filters.append(f"atempo={playback_speed:.5f}")
    return ",".join(filters)


def build_narration_track(
    file_name: str,
    video_duration_ms: int,
    segment_dir: Path,
) -> Path:
    segments = SYNCED_SEGMENTS[file_name]
    input_paths = []
    filter_parts = [
        f"anullsrc=r=24000:cl=mono,atrim=0:{video_duration_ms / 1000:.3f}[base]"
    ]
    mix_inputs = ["[base]"]

    for index, (start_seconds, text) in enumerate(segments):
        start_ms = int(start_seconds * 1000)
        next_start_ms = (
            int(segments[index + 1][0] * 1000) - 350
            if index + 1 < len(segments)
            else video_duration_ms - 250
        )
        allowed_ms = max(700, next_start_ms - start_ms)

        segment_path = segment_dir / f"{Path(file_name).stem}_{index:02d}.mp3"
        asyncio.run(synthesize(text, segment_path))
        input_paths.append(segment_path)

        segment_duration_ms = int(get_duration(segment_path) * 1000)
        stream_label = f"s{index}"
        source_label = f"in{index}"

        segment_filters = []
        if segment_duration_ms > allowed_ms:
            segment_filters.append(
                atempo_chain(segment_duration_ms / allowed_ms)
            )
        delay = f"adelay={start_ms}|{start_ms}"
        segment_filters.append(delay)
        filter_parts.append(
            f"[{index}:a]{','.join(segment_filters)}[{stream_label}]"
        )
        mix_inputs.append(f"[{stream_label}]")

    output_path = segment_dir / f"{Path(file_name).stem}_narration.mp3"
    filter_parts.append(
        "".join(mix_inputs) + f"amix=inputs={len(mix_inputs)}:normalize=0[aout]"
    )

    command = [FFMPEG, "-y"]
    for path in input_paths:
        command.extend(["-i", str(path)])
    command.extend(
        [
            "-filter_complex",
            ";".join(filter_parts),
            "-map",
            "[aout]",
            "-c:a",
            "mp3",
            "-b:a",
            "192k",
            "-t",
            f"{video_duration_ms / 1000:.3f}",
            str(output_path),
        ]
    )
    subprocess.run(command, check=True)
    return output_path


def mux_with_narration(video_path: Path, audio_path: Path, output_path: Path) -> None:
    video_duration = get_duration(video_path)
    subprocess.run(
        [
            FFMPEG,
            "-y",
            "-i",
            str(video_path),
            "-i",
            str(audio_path),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-t",
            f"{video_duration:.3f}",
            str(output_path),
        ],
        check=True,
    )


def main() -> None:
    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    ensure_backups()

    for file_name in SYNCED_SEGMENTS:
        source_video = BACKUP_DIR / file_name
        if not source_video.exists():
            raise FileNotFoundError(f"Missing source video backup: {source_video}")

        video_duration_ms = int(get_duration(source_video) * 1000)
        narration_track = build_narration_track(file_name, video_duration_ms, TEMP_DIR)
        mux_with_narration(source_video, narration_track, VIDEO_DIR / file_name)
        print(f"Synced narration generated for: {file_name}")


if __name__ == "__main__":
    main()
