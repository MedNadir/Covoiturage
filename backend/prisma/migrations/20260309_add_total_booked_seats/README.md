Cette migration ajoute les colonnes `totalSeats` et `bookedSeats` au modèle `Trip` et inclut un script de backfill pour initialiser les valeurs.

Étapes recommandées pour staging/prod (manuel contrôlé):

1) Pull du repo et positionnez-vous dans `backend`.

2) Assurez-vous d'avoir un backup/snapshot de la base de données staging/production.

3) Lancer la migration SQL (avec psql ou via prisma migrate) :

   psql $DATABASE_URL -f prisma/migrations/20260309_add_total_booked_seats/migration.sql

   - ou -

   npx prisma migrate deploy --preview-feature

4) Exécuter le script de backfill (node) contre la base staging:

   # installer les dépendances dans backend si nécessaire
   cd backend
   npm install
   NODE_ENV=staging DATABASE_URL="<staging-db-url>" npx ts-node prisma/scripts/backfill-seats.ts

   (Le script backfill met à jour `bookedSeats` et `totalSeats` en batch.)

5) Vérifications post-backfill :

   -- Vérifier qu'aucune ligne n'invalide la contrainte
   SELECT id FROM "Trip" WHERE bookedSeats < 0 OR bookedSeats > totalSeats;

   -- Vérifier cohérence sum reservations
   SELECT t.id FROM "Trip" t LEFT JOIN (
     SELECT "tripId", SUM("seatsReserved") as s FROM "Reservation" WHERE status = 'ACCEPTED' GROUP BY "tripId"
   ) r ON t.id = r."tripId" WHERE COALESCE(r.s,0) <> t.bookedSeats;

6) Déployer le backend qui utilise les nouveaux champs (ordre: DB -> backend).

7) Après période de validation, supprimer `availableSeats` si souhaité via une nouvelle migration.

Notes:
- Exécuter le backfill dans une fenêtre sans trafic ou en lecture seule si possible pour éviter races avec des réservations en cours.
- Si la base est volumineuse, ajuster `batchSize` dans le script.

