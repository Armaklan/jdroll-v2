-- Ajoute le statut Clôturé aux feedbacks. Les clôturés sont masqués par défaut
-- dans les listes et restent accessibles via le filtre includeClosed.
ALTER TABLE `feedback`
  MODIFY `status` enum('nouveau','planifie','rejete','cloture') NOT NULL DEFAULT 'nouveau';
