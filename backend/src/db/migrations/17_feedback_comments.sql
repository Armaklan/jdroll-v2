-- Commentaires de feedback et contenus HTML longs.
-- La table legacy feedback_comment est conservée ; l'index permet de charger
-- efficacement le fil chronologique d'une page de détail.

ALTER TABLE `feedback`
  MODIFY `content` longtext NOT NULL;

ALTER TABLE `feedback_comment`
  MODIFY `content` longtext NOT NULL;

ALTER TABLE `feedback_comment`
  ADD KEY `IDX_FEEDBACK_COMMENT_FEEDBACK_DATE` (`feedback_id`,`create_date`);
